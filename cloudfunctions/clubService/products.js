const crypto=require('crypto');
const seeds=require('./catalog').services;
module.exports=(cloud,db)=>{
  const products=db.collection('club_products');
  const categories=['全部','文官 · 包时娱乐','武官 · 保底护航'];
  async function read(ref){try{return (await ref.get()).data||null;}catch(e){if(/not exist|not found|-502005/i.test(String(e.message)))return null;throw e;}}
  function admin(role){if(role?.role!=='admin'||role.active!==true)throw Error('需要管理权限');}
  function validId(id){if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id))throw Error('商品编号无效');return id;}
  function text(value,max,label,optional=false){const s=typeof value==='string'?value.trim():'';if((!s&&!optional)||s.length>max)throw Error('商品'+label+'需为 '+(optional?0:1)+' 至 '+max+' 字');return s;}
  function clean(input={}){
    if(!['hour','package'].includes(input.pricing))throw Error('商品计价方式无效');
    if(!Number.isSafeInteger(input.price)||input.price<1||input.price>99999999)throw Error('商品价格需为 0.01 至 999999.99 币');
    if(!Number.isInteger(input.sortOrder)||input.sortOrder<0||input.sortOrder>9999)throw Error('商品排序需为 0 至 9999 的整数');
    if(typeof input.active!=='boolean')throw Error('商品上下架状态无效');
    if(!Array.isArray(input.tags)||input.tags.length>4)throw Error('商品标签最多 4 个');
    return {name:text(input.name,40,'名称'),subtitle:text(input.subtitle,100,'简介',true),description:text(input.description,1000,'说明'),pricing:input.pricing,category:input.pricing==='hour'?categories[1]:categories[2],unit:input.pricing==='hour'?'小时':'单',price:input.price,sortOrder:input.sortOrder,active:input.active,tags:[...new Set(input.tags.map(t=>text(t,12,'标签')))]};
  }
  function version(item,expected){if(!Number.isSafeInteger(expected)||expected!==item.version)throw Error('商品已被修改，请刷新后再操作');}
  async function present(items){
    const fileList=[...new Set(items.map(i=>i.imageFileID).filter(Boolean))],urls=new Map();
    if(fileList.length){try{const result=await cloud.getTempFileURL({fileList});for(const f of result.fileList||[])if(f.status===0&&f.tempFileURL)urls.set(f.fileID,f.tempFileURL);}catch(e){console.error('product image preview failed',e.message);}}
    return items.map(i=>({id:i._id,name:i.name,subtitle:i.subtitle,description:i.description,category:i.category,pricing:i.pricing,unit:i.unit,soldOut:i.stock===0,price:i.price,tags:i.tags||[],sortOrder:i.sortOrder,active:i.active,version:i.version,hasImage:!!i.imageFileID,imageUrl:urls.get(i.imageFileID)||''}));
  }
  async function purchase(tx,id,expectedVersion){
    const item=await read(tx.collection('club_products').doc(validId(id)));
    if(!item||item.active!==true)throw Error('商品不存在或已下架，请重新选择');
    if(item.stock===0)throw Error('商品库存不足');
    if(!Number.isSafeInteger(expectedVersion)||expectedVersion!==item.version)throw Error('商品信息已更新，请刷新后重新确认价格');
    clean(item);return {...item,id:item._id};
  }
  function decode(base64){
    const max=1024*1024;
    if(typeof base64!=='string'||base64.length>Math.ceil(max/3)*4||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))throw Error('商品图片需为不超过 1 MB 的 JPG、PNG 或 WebP');
    const bytes=Buffer.from(base64,'base64');let ext='';
    if(bytes.length<12||bytes.length>max)throw Error('商品图片大小无效');
    if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';
    else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)ext='jpg';
    else if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')ext='webp';
    if(!ext)throw Error('商品图片格式不支持');return {bytes,ext};
  }
  async function handle(event,openid,role){
    if(event.action==='productList'){
      const scope=event.scope||'public';if(!['public','admin'].includes(scope))throw Error('商品查询范围无效');if(scope==='admin')admin(role);
      const page=Number(event.page||0),category=event.category||'全部';
      if(!Number.isSafeInteger(page)||page<0||!categories.includes(category))throw Error('商品查询参数无效');
      const fields=scope==='admin'?{}:{active:true};if(category!=='全部')fields.category=category;
      if(event.storeTag){
        if(!['SY电竞','死爷电竞','和平地铁'].includes(event.storeTag))throw Error('商品专区无效');
        fields.tags=event.storeTag;
      }
      const result=await products.where(fields).orderBy('sortOrder','asc').orderBy('_id','asc').skip(page*20).limit(21).get();
      return {items:await present(result.data.slice(0,20)),hasMore:result.data.length>20};
    }
    if(event.action==='productGet'){
      const scope=event.scope||'public';if(!['public','admin'].includes(scope))throw Error('商品查询范围无效');if(scope==='admin')admin(role);
      const item=await read(products.doc(validId(event.id)));if(!item||(scope!=='admin'&&!item.active))throw Error('商品不存在或已下架，请重新选择');
      return (await present([item]))[0];
    }
    admin(role);
    if(event.action==='productInitialize'){
      let added=0;
      for(const [index,seed] of seeds.entries()){
        const inserted=await db.runTransaction(async tx=>{const ref=tx.collection('club_products').doc(seed.id);if(await read(ref))return false;const now=new Date().toISOString();await ref.set({data:{...clean({...seed,sortOrder:index,active:true}),version:1,imageFileID:'',imageHistory:[],createdAt:now,updatedAt:now,history:[{at:now,actor:openid,action:'initialize'}]}});return true;});
        if(inserted)added++;
      }return {added};
    }
    if(event.action==='productSave'){
      const input=clean(event.input),isNew=!event.id;
      if(isNew&&!/^[a-zA-Z0-9_-]{10,40}$/.test(String(event.requestId||'')))throw Error('商品新增请求编号无效');
      const id=isNew?'P_'+crypto.createHash('sha256').update(openid+':'+event.requestId).digest('hex').slice(0,24):validId(event.id);
      if(isNew)input.active=false;
      await db.runTransaction(async tx=>{
        const ref=tx.collection('club_products').doc(id),old=await read(ref),now=new Date().toISOString();
        if(isNew&&old){if(old.creationRequestId!==event.requestId||Object.keys(input).some(k=>JSON.stringify(input[k])!==JSON.stringify(old[k])))throw Error('商品新增请求已处理，请返回列表查看');return;}
        if(!isNew){if(!old)throw Error('商品不存在');version(old,event.expectedVersion);}
        const next={...input,version:old?old.version+1:1,updatedAt:now,history:[...(old?.history||[]),{at:now,actor:openid,action:old?'edit':'create',previousPrice:old?.price??null,price:input.price,active:input.active}].slice(-100)};
        if(old)await ref.update({data:next});else await ref.set({data:{...next,imageFileID:'',imageHistory:[],createdAt:now,creationRequestId:event.requestId}});
      });return (await present([await read(products.doc(id))]))[0];
    }
    if(['productImageUpload','productImageRemove'].includes(event.action)){
      const id=validId(event.id),before=await read(products.doc(id));if(!before)throw Error('商品不存在');version(before,event.expectedVersion);
      let fileID='';
      if(event.action==='productImageUpload'){
        const {bytes,ext}=decode(event.base64);
        const uploaded=await cloud.uploadFile({cloudPath:'products/'+id+'/'+crypto.randomBytes(16).toString('hex')+'.'+ext,fileContent:bytes});fileID=uploaded.fileID;if(!fileID)throw Error('商品图片上传失败');
      }
      try{await db.runTransaction(async tx=>{const ref=tx.collection('club_products').doc(id),old=await read(ref);if(!old)throw Error('商品不存在');version(old,event.expectedVersion);const now=new Date().toISOString();await ref.update({data:{imageFileID:fileID,version:old.version+1,updatedAt:now,imageHistory:[...(old.imageHistory||[]),...(old.imageFileID?[{fileID:old.imageFileID,replacedAt:now}]:[])],history:[...(old.history||[]),{at:now,actor:openid,action:event.action}].slice(-100)}});});}
      catch(e){if(fileID)try{await cloud.deleteFile({fileList:[fileID]});}catch(cleanupError){console.error('orphan product image',fileID,cleanupError.message);}throw e;}
      return (await present([await read(products.doc(id))]))[0];
    }
    throw Error('未知商品操作');
  }
  return {handle,purchase};
};
