const crypto=require('crypto');
module.exports=(cloud,db)=>{
  const orders=db.collection('club_orders');
  const maxBytes=1024*1024;
  const editable=(order,openid,role)=>order&&role?.role==='worker'&&order.assignedOpenid===openid&&order.status==='serving';
  async function read(id){try{return (await orders.doc(id).get()).data;}catch(e){if(/not exist|not found|-502005/i.test(String(e.message)))throw Error('订单不存在');throw e;}}
  function validId(id){if(!/^DL_[a-zA-Z0-9_-]{10,120}$/.test(String(id||'')))throw Error('订单编号无效');}
  function decode(base64){
    if(typeof base64!=='string'||!base64||base64.length>Math.ceil(maxBytes/3)*4||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))throw Error('完结图片需为不超过 1 MB 的图片');
    const buffer=Buffer.from(base64,'base64');let ext='';
    if(buffer.length<12||buffer.length>maxBytes)throw Error('完结图片大小无效');
    if(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';
    else if(buffer[0]===255&&buffer[1]===216&&buffer[2]===255)ext='jpg';
    else if(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')ext='webp';
    if(!ext)throw Error('完结图片仅支持 JPG、PNG 或 WebP');
    return {buffer,ext};
  }
  async function cleanup(fileID){try{await cloud.deleteFile({fileList:[fileID]});}catch(e){console.error('evidence cleanup failed',e.message);}}
  const allFiles=order=>[...(order?.completionDraft||[]),...(order?.completionSubmission?.files||[]),...(order?.completionArchive||[]).flatMap(s=>s.files||[])];
  async function handle(event,openid,role){
    validId(event.id);
    const order=await read(event.id);
    if(event.action==='evidenceUpload'){
      if(role?.role!=='worker'||order.assignedOpenid!==openid)throw Error('无权上传此订单完结图片');
      const requestId=event.requestId;
      if(requestId!==undefined&&!/^[a-zA-Z0-9_-]{10,64}$/.test(requestId))throw Error('完结图片请求编号无效');
      const {buffer,ext}=decode(event.base64);
      const digest=crypto.createHash('sha256').update(buffer).digest('hex');
      function replay(current){
        if(!requestId)return null;
        if((current.completionRemovedRequests||[]).includes(requestId))throw Error('完结图片已删除，请重新选择');
        const found=allFiles(current).find(f=>f.requestId===requestId&&f.uploadedBy===openid);
        if(found&&found.digest!==digest)throw Error('完结图片重试内容不一致，请重新选择');
        return found;
      }
      const existing=replay(order);if(existing)return {id:existing.id};
      if(!editable(order,openid,role))throw Error('无权上传此订单完结图片');
      if((order.completionDraft||[]).length>=6)throw Error('完结图片最多 6 张');
      const id=crypto.randomBytes(16).toString('hex');
      const path='completion/'+crypto.createHash('sha256').update(event.id).digest('hex')+'/'+id+'.'+ext;
      const uploaded=await cloud.uploadFile({cloudPath:path,fileContent:buffer});
      if(!uploaded.fileID)throw Error('完结图片上传失败，请重试');
      const file={id,fileID:uploaded.fileID,uploadedBy:openid,uploadedAt:new Date().toISOString(),...(requestId?{requestId,digest}:{})};
      let saved;
      try{
        saved=await db.runTransaction(async tx=>{
          const ref=tx.collection('club_orders').doc(event.id),current=(await ref.get()).data;
          const employee=(await tx.collection('club_staff_roles').doc(openid).get()).data;
          if(employee?.role!=='worker'||employee.active!==true||current.assignedOpenid!==openid)throw Error('无权上传此订单完结图片');
          const duplicate=replay(current);if(duplicate)return duplicate;
          if(!editable(current,openid,employee))throw Error('订单状态已变化，无法上传图片');
          if((current.completionDraft||[]).length>=6)throw Error('完结图片最多 6 张');
          await ref.update({data:{completionDraft:[...(current.completionDraft||[]),file]}});
          return file;
        });
      }catch(e){
        // A lost commit response must not cause deletion of a successfully saved image.
        let latest;try{latest=await read(event.id);}catch(readError){throw e;}
        const attached=allFiles(latest).find(f=>f.fileID===file.fileID);
        if(!attached)await cleanup(file.fileID);
        if(attached&&latest.assignedOpenid===openid)return {id:attached.id};
        throw e;
      }
      if(saved.fileID!==file.fileID)await cleanup(file.fileID);
      return {id:saved.id};
    }
    if(event.action==='evidenceRemove'){
      let removed;
      await db.runTransaction(async tx=>{
        const ref=tx.collection('club_orders').doc(event.id),current=(await ref.get()).data;
        if(!editable(current,openid,role))throw Error('无权修改完结图片');
        removed=(current.completionDraft||[]).find(f=>f.id===event.evidenceId);
        if(!removed)throw Error('完结图片不存在或已提交');
        await ref.update({data:{completionDraft:current.completionDraft.filter(f=>f.id!==event.evidenceId),completionRemovedRequests:[...(current.completionRemovedRequests||[]),...(removed.requestId?[removed.requestId]:[])]}});
      });
      await cleanup(removed.fileID);return {removed:true};
    }
    if(event.action==='evidencePreview'){
      const allowed=order.ownerOpenid===openid||role?.role==='admin'||(role?.role==='worker'&&order.assignedOpenid===openid);
      if(!allowed)throw Error('无权查看完结图片');
      const drafts=(role?.role==='admin'||order.assignedOpenid===openid)?(order.completionDraft||[]):[];
      const submitted=order.completionSubmission?.files||[];
      const files=[...drafts,...submitted];
      if(!files.length)return {drafts:[],submitted:[]};
      const result=await cloud.getTempFileURL({fileList:[...new Set(files.map(f=>f.fileID))]});
      const urls=new Map((result.fileList||[]).filter(f=>f.status===0&&f.tempFileURL).map(f=>[f.fileID,f.tempFileURL]));
      if(files.some(f=>!urls.has(f.fileID)))throw Error('完结图片暂时无法读取，请重试');
      const decorate=f=>({id:f.id,url:urls.get(f.fileID)});
      return {drafts:drafts.map(decorate),submitted:submitted.map(decorate)};
    }
    throw Error('未知完结图片操作');
  }
  function submit(order,openid,payload){
    const ids=payload.evidenceIds;
    if(!Array.isArray(ids)||ids.length<1||ids.length>6||new Set(ids).size!==ids.length)throw Error('完结图片需上传 1 至 6 张');
    const files=ids.map(id=>(order.completionDraft||[]).find(f=>f.id===id));
    if(ids.length!==(order.completionDraft||[]).length||files.some(f=>!f))throw Error('完结图片未上传至当前订单，请刷新后重试');
    const note=String(payload.completionNote||'').trim();if(note.length>200)throw Error('完结说明不能超过 200 字');
    const submission={id:crypto.randomBytes(16).toString('hex'),files,note,submittedBy:openid,submittedAt:new Date().toISOString(),status:'pending'};
    return {completionSubmission:submission,completionDraft:[],completionArchive:[...(order.completionArchive||[]),...(order.completionSubmission?[order.completionSubmission]:[])]};
  }
  function review(order,openid,payload,approved){
    const current=order.completionSubmission;
    if(!current||current.status!=='pending'||current.id!==payload.submissionId)throw Error('完结审核内容已变化，请刷新');
    const reason=String(payload.resolution||'').trim();if(reason.length<5||reason.length>200)throw Error('完结审核说明需为 5 至 200 字');
    return {completionSubmission:{...current,status:approved?'approved':'rejected',reviewReason:reason,reviewedBy:openid,reviewedAt:new Date().toISOString()}};
  }
  return {handle,submit,review};
};

