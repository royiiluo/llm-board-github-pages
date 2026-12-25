// Static data builder. Uses only the Node.js standard library.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = path.join(root,'data');
const [cmd='check',input] = process.argv.slice(2);
const MiB=1024**2, warn=5*MiB, limit=20*MiB;
const files=new Map();
const folders={events:'events',boardSnapshots:'boards',pricing:'pricing'};
const encode=x=>Buffer.from(JSON.stringify(x)+'\n');
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const inData=name=>path.join(dir,name);
const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,obj[k]]));
const stamp=t=>new Date(Date.parse(t)+8*3600000).toISOString().slice(0,10);
const shown=e=>e.publishedOn||e.observedOn||e.effectiveOn;
function date(s){
  assert.match(s,/^\d{4}-\d\d-\d\d$/);
  assert.equal(new Date(s).toISOString().slice(0,10),s);
  return s;
}
function groups(rows,key){
  const out=new Map();
  for(const row of rows){
    const k=key(row);
    if(!out.has(k))out.set(k,[]);
    out.get(k).push(row);
  }
  return out;
}
function put(name,value){
  const b=encode(value);
  assert(b.length<limit,name+' 达到 20 MiB，请拆小单条记录或精简基础资料');
  assert(!files.has(name),'重复路径 '+name);
  files.set(name,b);
  return {path:name,bytes:b.length,sha256:sha(b)};
}
// Keep records intact. Never silently truncate a large snapshot.
function chunks(prefix,rows){
  const parts=[];
  let batch=[],size=2;
  function flush(){
    const suffix=parts.length?'.'+String(parts.length+1).padStart(3,'0'):'';
    parts.push({...put(prefix+suffix+'.json',batch),count:batch.length});
    batch=[];size=2;
  }
  for(const row of rows){
    const n=encode(row).length;
    if(size+n>=limit && batch.length)flush();
    batch.push(row);size+=n;
  }
  if(batch.length)flush();
  return parts;
}
function list(base,rel=''){
  if(!fs.existsSync(path.join(base,rel)))return [];
  return fs.readdirSync(path.join(base,rel),{withFileTypes:true}).flatMap(f=>{
    if(f.name==='.git')return [];
    const name=rel?rel+'/'+f.name:f.name;
    assert(!f.isSymbolicLink(),'请移除符号链接 '+name);
    return f.isDirectory()?list(base,name):[name];
  }).sort();
}
function checkSizes(entries){
  let total=0,max=0;
  for(const [name,n] of entries){
    total+=n;max=Math.max(max,n);
    if(n>warn)console.warn('容量提醒：'+name+' '+(n/MiB).toFixed(2)+' MiB');
    assert(n<limit,name+' 达到 20 MiB，请先拆分。');
  }
  console.log('站点 '+(total/1e6).toFixed(3)+' MB，最大文件 '+(max/1024).toFixed(1)+' KiB');
  if(total>=800e6)console.warn('容量提醒：站点已达到 800 MB，请迁出较早归档。');
  assert(total<1e9,'站点已达到 1 GB，请先迁出历史数据。');
}
function checkIndex(){
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:64*MiB});
  assert.equal(git('rev-parse','--show-prefix').trim(),'','请在仓库根目录部署项目');
  const entries=git('ls-tree','-rlz',git('write-tree').trim()).split('\0').filter(Boolean).map(line=>{
    const [info,...parts]=line.split('\t');
    return [parts.join('\t'),Number(info.split(/\s+/).at(-1))||0];
  });
  checkSizes(entries);
  git('diff','--quiet','--','data','tools/radar.mjs');
  const tracked=new Set(entries.map(([name])=>name));
  for(const name of ['index.html','tools/radar.mjs',...list(dir).map(n=>'data/'+n)])
    assert(tracked.has(name),'未暂存 '+name);
}
function build(){
  assert(['migrate','build','check','staged'].includes(cmd),'用法：node tools/radar.mjs migrate <旧文件> | build | check | staged');
  const migrate=cmd==='migrate', check=cmd==='check'||cmd==='staged';
  if(cmd==='staged')checkIndex();
  if(migrate)assert(input&&!fs.existsSync(dir),'迁移需要旧文件和空闲的 data 路径');
  const data=migrate?read(input):read(inData('catalog.json'));
  assert.match(data.schemaVersion,/^1\./);
  const today=stamp(data.meta.snapshotAt);
  const existing=list(dir);
  // Original ordering is frozen once for lossless offline v1 exports.
  const order=migrate?{}:read(inData('legacy-order.json'));
  const archive={},paths=new Map();
  for(const [key,folder] of Object.entries(folders)){
    const original=new Map();
    if(migrate)order[key]=data[key].map(r=>r.id);
    else{
      assert(!Object.hasOwn(data,key),'请把 '+key+' 放在归档中');
      data[key]=existing.filter(p=>p.startsWith(folder+'/')&&p.endsWith('.json')).flatMap(p=>{
        const values=read(inData(p));
        assert(Array.isArray(values),p+' 应为数组');
        const period=p.split('/')[1].split('.')[0];
        for(const record of values)original.set(record.id,period);
        return values;
      });
    }
    const seq=new Map(order[key].map((id,i)=>[id,i]));
    data[key].sort((a,b)=>(seq.get(a.id)??Infinity)-(seq.get(b.id)??Infinity));
    assert.equal(new Set(data[key].map(r=>r.id)).size,data[key].length,key+' ID 重复');
    const buckets=groups(data[key],r=>{
      assert(r.id!=null,key+' 缺少 ID');
      if(key==='boardSnapshots')return stamp(r.batchAt);
      if(key==='pricing')return date(r.observedOn).slice(0,7);
      date(shown(r));
      return date(r.observedOn||r.publishedOn||original.get(r.id)||today);
    });
    archive[key]=[];
    for(const period of [...buckets.keys()].sort().reverse()){
      const rows=buckets.get(period);
      let start=0;
      for(const part of chunks(folder+'/'+period,rows)){
        const index=archive[key].length;
        archive[key].push({...part,period});
        for(const r of rows.slice(start,start+part.count))paths.set(key+':'+r.id,index);
        start+=part.count;
      }
    }
  }
  const {events,boardSnapshots,pricing,...catalog}=data;
  const manifest={format:2,catalog:put('catalog.json',catalog),order:put('legacy-order.json',order),
    archive,months:[],latest:[]};
  const index=(rows,label)=>{
    const ids=new Set(rows.map(r=>r.id));
    assert(ids.size===rows.length&&!ids.has(undefined),label+' ID 错误或重复');
    return id=>assert(ids.has(id),label+' ID 不存在 '+id);
  };
  const vendor=index(data.vendors,'厂商'),model=index(data.models,'模型'),source=index(data.sources,'来源');
  const board=index(data.leaderboards,'分榜'),resource=index(data.resources,'资源'),product=index(data.products,'产品');
  data.models.forEach(m=>vendor(m.vendorId));
  for(const p of data.products){
    if(p.vendorId!=null)vendor(p.vendorId);
    if(p.gameApplications){
      assert(p.summary && p.validationTip && p.gameStages?.length,'产品简介、环节或验收建议缺失 '+p.id);
      assert.deepEqual(Object.keys(p.gameApplications).sort(),[...p.gameStages].sort(),'游戏环节与用例不一致 '+p.id);
      for(const [stage,use] of Object.entries(p.gameApplications)){
        assert(data.taxonomy.gameStages[stage] && use.task && use.deliverable,'无效的游戏用例 '+p.id+' '+stage);
      }
    }
    if(p.url)assert(/^https?:\/\//.test(p.url),'产品链接格式错误 '+p.id);
    (p.benchmarkIds||[]).forEach(board);
  }
  data.leaderboards.forEach(b=>source(b.sourceId));
  const latest=new Map();
  for(const b of boardSnapshots){
    board(b.boardId);
    for(const r of b.entries){
      if(r.modelId!=null)model(r.modelId);
      if(r.productId!=null)product(r.productId);
      if(r.resourceId)resource(r.resourceId);
    }
    if(!latest.has(b.boardId)||Date.parse(b.batchAt)>Date.parse(latest.get(b.boardId).batchAt))latest.set(b.boardId,b);
  }
  const batches=[...latest.values()];
  manifest.latest=[...new Set(batches.map(b=>paths.get('boardSnapshots:'+b.id)))];
  manifest.boardFiles=Object.fromEntries(batches.map(b=>[b.boardId,paths.get('boardSnapshots:'+b.id)]));
  const ranked=batches.flatMap(b=>b.entries);
  const counts={events:events.length,stories:new Set(events.map(e=>e.storyId)).size,entries:ranked.length,
    byModel:{},byVendor:{},onBoard:{}};
  for(const r of ranked)if(r.rank>0&&r.modelId!=null)counts.onBoard[r.modelId]=1;
  for(const e of events){
    assert(Number.isSafeInteger(e.id)&&e.id>0&&e.storyId&&e.sourceIds.length,'动态编号、主题或来源缺失 '+e.id);
    e.modelIds.forEach(model);e.vendorIds.forEach(vendor);e.sourceIds.forEach(source);e.productIds.forEach(product);
    for(const id of e.modelIds)counts.byModel[id]=(counts.byModel[id]||0)+1;
    for(const id of e.vendorIds)counts.byVendor[id]=(counts.byVendor[id]||0)+1;
  }
  const sorted=events.slice().sort((a,b)=>shown(b).localeCompare(shown(a)));
  for(const [month,rows] of groups(sorted,e=>shown(e).slice(0,7))){
    const slim=rows.map(e=>[e.id,e.storyId,shown(e),e.category,e.importance,e.vendorIds,e.modelIds,e.productIds,
      e.vendorIds.length?'':e.vendorName,archive.events[paths.get('events:'+e.id)].path]);
    const terms=rows.map(e=>[e.id,e.title,e.conclusion,e.modelName,e.keyNumbers]);
    manifest.months.push({month,models:[...new Set(rows.flatMap(e=>e.modelIds))],products:[...new Set(rows.flatMap(e=>e.productIds))],
      index:chunks('index/'+month,slim),search:chunks('search/'+month,terms)});
  }
  const headlines=new Map();
  for(const filter of [e=>e.importance==='high',e=>e.category==='agent',e=>e.category==='world']){
    const seen=new Set();
    for(const e of sorted){
      if(!filter(e)||!(e.publishedOn||e.observedOn)||shown(e)>today||seen.has(e.storyId))continue;
      seen.add(e.storyId);
      headlines.set(e.id,{...pick(e,'id storyId title conclusion category importance eventType'),publishedDate:shown(e)});
      if(seen.size===8)break;
    }
  }
  const leaders=batches.filter(b=>b.entries.length).map(b=>{
    const r=b.entries.reduce((a,x)=>(x.rank||Infinity)<(a.rank||Infinity)?x:a);
    return {...pick(b,'id boardId batchAt'),count:b.entries.length,entries:[pick(r,'id rank name category modelId metrics')]};
  });
  const ids=new Set(data.leaderboards.map(b=>b.sourceId));
  manifest.revision=sha(encode(manifest));
  const overview={format:2,revision:manifest.revision,counts,headlines:sorted.filter(e=>headlines.has(e.id)).map(e=>headlines.get(e.id)),
    ...pick(data,'schemaVersion meta taxonomy sourceStatus vendors watchlist'),
    models:data.models.map(m=>pick(m,'id name category vendorId openWeights')),
    products:data.products.map(p=>pick(p,'id name category vendorId sourceCheckedOn')),
    sources:data.sources.filter(s=>ids.has(s.id)),resources:[],events:[],
    leaderboards:data.leaderboards,boardSnapshots:leaders};
  manifest.overview=put('overview.json',overview);
  put('manifest.json',manifest);
  const managed=/^(?:(events|boards|pricing|index|search)\/\d{4}-\d\d(?:-\d\d)?(?:\.\d{3,})?|catalog|legacy-order|overview|manifest)\.json$/;
  const stale=existing.filter(p=>managed.test(p)&&!files.has(p));
  for(const name of existing)assert(managed.test(name),'未识别的数据文件 '+name);
  const site=list(root).filter(p=>!p.startsWith('data/')).map(p=>[p,fs.statSync(path.join(root,p)).size]);
  checkSizes([...site,...[...files].map(([k,b])=>['data/'+k,b.length])]);
  if(check)assert(!stale.length,'存在过期数据，请运行 build');
  for(const [name,b] of files){
    const dest=inData(name);
    if(fs.existsSync(dest)&&fs.readFileSync(dest).equals(b))continue;
    assert(!check,'数据未同步 '+name+'，请运行 node tools/radar.mjs build');
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest+'.tmp',b);
    fs.renameSync(dest+'.tmp',dest);
    console.log('更新 '+name);
  }
  if(!check)for(const name of stale)fs.unlinkSync(inData(name));
  console.log('通过：'+files.size+' 个文件，'+events.length+' 条动态，'+boardSnapshots.length+' 个榜单批次，'+pricing.length+' 条价格。');
}
try{build()}catch(err){console.error('检查失败：'+err.message);process.exitCode=1}
