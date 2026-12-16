const crypto=require('crypto');
module.exports=(cloud,db)=>{
  const staff=db.collection('club_staff_roles');
  async function read(ref){try{return (await ref.get()).data||null;}catch(e){if(/not exist|not found|-502005/i.test(e.message))return null;throw e;}}
  const allowed=r=>r?.role==='worker'&&r.active===true;
  async function present(r){
    let avatarUrl='',avatarUnavailable=false;
    if(r.avatarFileID)try{const result=await cloud.getTempFileURL({fileList:[r.avatarFileID]});avatarUrl=result.fileList?.find(f=>f.fileID===r.avatarFileID&&f.status===0)?.tempFileURL||'';avatarUnavailable=!avatarUrl;}catch(e){avatarUnavailable=true;}
    return {name:r.name||'俱乐部打手',category:r.category||'',version:r.profileVersion||0,hasAvatar:!!r.avatarFileID,avatarUrl,avatarUnavailable};
  }
  async function cleanup(files){if(files.length)try{await cloud.deleteFile({fileList:files});}catch(e){console.error('worker avatar cleanup failed');}}
  function image(value){
    if(typeof value!=='string'||value.length>349528||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw Error('头像需为不超过 256 KB 的图片');
    const buffer=Buffer.from(value,'base64');let ext='';
    if(buffer.length<12||buffer.length>262144)throw Error('头像大小无效');
    if(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';
    else if(buffer[0]===255&&buffer[1]===216&&buffer[2]===255)ext='jpg';
    else if(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')ext='webp';
    if(!ext)throw Error('头像仅支持 PNG、JPG 或 WebP');return {buffer,ext};
  }
  async function handle(event,openid,role){
    if(!allowed(role))throw Error('需要已启用的打手权限');
    if(event.id&&event.id!==openid)throw Error('无权修改其他打手资料');
    const current=await read(staff.doc(openid));if(!allowed(current))throw Error('需要已启用的打手权限');
    if(event.action==='workerProfileGet')return present(current);
    if(event.action!=='workerProfileSave')throw Error('未知打手资料操作');
    const input=event.input||{},name=typeof input.name==='string'?input.name.trim():'';
    if(!name||name.length>24||/[\r\n\t<>]/.test(name))throw Error('昵称需为 1 至 24 字，不能含换行或尖括号');
    const mode=input.avatarMode;
    if(!['keep','replace','remove'].includes(mode))throw Error('头像操作无效');
    if(!Number.isSafeInteger(event.expectedVersion)||event.expectedVersion<0||!/^[a-zA-Z0-9_-]{10,64}$/.test(event.requestId||''))throw Error('资料保存请求无效');
    const decoded=mode==='replace'?image(input.avatarBase64):null;
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify({name,mode,version:event.expectedVersion,image:decoded?crypto.createHash('sha256').update(decoded.buffer).digest('hex'):''})).digest('hex');
    const replay=r=>r?.profileRequestId===event.requestId&&r.profileFingerprint===fingerprint;
    if(replay(current))return present(current);
    if((current.profileVersion||0)!==event.expectedVersion||current.profileRequestId===event.requestId)throw Error('资料已变化，请刷新后修改');
    let uploaded='',oldFile='',saved;
    try{
      if(decoded){const result=await cloud.uploadFile({cloudPath:'avatars/'+crypto.createHash('sha256').update(openid).digest('hex')+'/'+crypto.randomBytes(16).toString('hex')+'.'+decoded.ext,fileContent:decoded.buffer});if(!result.fileID)throw Error('头像上传失败');uploaded=result.fileID;}
      saved=await db.runTransaction(async tx=>{
        const ref=tx.collection('club_staff_roles').doc(openid),worker=await read(ref);
        if(!allowed(worker))throw Error('需要已启用的打手权限');
        if(replay(worker))return worker;
        if((worker.profileVersion||0)!==event.expectedVersion)throw Error('资料已变化，请刷新后修改');
        const avatarFileID=mode==='keep'?(worker.avatarFileID||''):mode==='replace'?uploaded:'';
        oldFile=worker.avatarFileID&&worker.avatarFileID!==avatarFileID?worker.avatarFileID:'';
        const now=new Date().toISOString(),patch={name,avatarFileID,profileVersion:(worker.profileVersion||0)+1,profileRequestId:event.requestId,profileFingerprint:fingerprint,profileUpdatedAt:now};
        // Explicit allowlist: permissions, assessment, reservations and payout identity stay server-managed.
        await ref.update({data:patch});return {...worker,...patch};
      });
    }catch(e){
      let latest;try{latest=await read(staff.doc(openid));}catch(readError){throw e;}
      if(uploaded&&latest?.avatarFileID!==uploaded)await cleanup([uploaded]);
      if(allowed(latest)&&replay(latest))return present(latest);throw e;
    }
    await cleanup([oldFile,...(uploaded&&uploaded!==saved.avatarFileID?[uploaded]:[])].filter(Boolean));
    return present(saved);
  }
  return {handle,present};
};
