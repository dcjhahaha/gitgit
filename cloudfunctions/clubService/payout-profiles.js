const crypto=require('crypto');
// These records contain private payout details, separate from public staff profiles.
module.exports=(cloud,db)=>{
  const channels=['wechat','alipay'];
  async function read(ref){try{return (await ref.get()).data||null;}catch(e){if(/not exist|not found|-502005/i.test(e.message))return null;throw e;}}
  function publicRecord(r){if(!r)return null;return {id:r._id,workerName:r.workerName,realName:r.realName,phone:r.phone,version:r.version,status:r.status,hasWechat:!!r.wechatFile,hasAlipay:!!r.alipayFile,reviewReason:r.reviewReason||'',updatedAt:r.updatedAt,submittedAt:r.submittedAt,reviewedAt:r.reviewedAt||'',verification:'manual'};}
  async function employee(tx,id,role){const staff=await read(tx.collection('club_staff_roles').doc(id));if(staff?.role!==role||staff.active!==true)throw Error('收款资料操作权限已变化，请重新进入');return staff;}
  function decode(value){
    if(typeof value!=='string'||!value||value.length>1398104||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw Error('收款码请使用不超过 1 MB 的图片');
    const buffer=Buffer.from(value,'base64');let ext='';
    if(buffer.length<12||buffer.length>1048576)throw Error('收款码大小无效');
    if(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';
    else if(buffer[0]===255&&buffer[1]===216&&buffer[2]===255)ext='jpg';
    else if(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')ext='webp';
    if(!ext)throw Error('收款码仅支持 PNG、JPG 或 WebP');return {buffer,ext};
  }
  async function cleanup(ids){if(!ids.length)return;try{await cloud.deleteFile({fileList:ids});}catch(e){console.error('payout image cleanup failed');}}
  return async(event,openid,role)=>{
    if(!['worker','admin'].includes(role?.role)||role.active!==true)throw Error('需要打手或管理员权限');
    const profiles=db.collection('club_payout_profiles');
    const id=event.id||openid;
    if(typeof id!=='string'||!id||id.length>80)throw Error('收款资料编号无效');
    if(event.action==='payoutList'){
      if(role.role!=='admin')throw Error('需要管理权限');
      const status=event.status||'pending',page=Number(event.page||0);
      if(!['pending','approved','rejected'].includes(status)||!Number.isSafeInteger(page)||page<0)throw Error('收款资料筛选无效');
      const result=await profiles.where({status}).orderBy('updatedAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
      return {items:result.data.slice(0,20).map(r=>({id:r._id,workerName:r.workerName,phone:r.phone.slice(0,3)+'****'+r.phone.slice(-4),status:r.status,updatedAt:r.updatedAt})),hasMore:result.data.length>20};
    }
    if(role.role!=='admin'&&id!==openid)throw Error('无权访问其他打手的收款资料');
    const current=await read(profiles.doc(id));
    if(event.action==='payoutGet')return publicRecord(current);
    if(event.action==='payoutImage'){
      if(!channels.includes(event.channel)||!current||current.version!==event.expectedVersion)throw Error('收款资料已变化，请刷新后查看');
      const fileID=current[event.channel+'File'];if(!fileID)throw Error('收款码尚未提交');
      const result=await cloud.getTempFileURL({fileList:[{fileID,maxAge:300}]});
      const file=(result.fileList||[]).find(f=>f.fileID===fileID&&f.status===0&&f.tempFileURL);
      if(!file)throw Error('收款码暂时无法读取，请重试');return {url:file.tempFileURL};
    }
    if(event.action==='payoutSubmit'){
      if(role.role!=='worker'||id!==openid)throw Error('需要打手本人提交收款资料');
      const input=event.input||{},realName=typeof input.realName==='string'?input.realName.trim():'',phone=typeof input.phone==='string'?input.phone.trim():'';
      if(realName.length<2||realName.length>40||/[\d<>\r\n]/.test(realName))throw Error('收款姓名请填写本人真实姓名（2 至 40 字）');
      if(!/^1\d{10}$/.test(phone))throw Error('收款手机号请填写 11 位大陆手机号');
      if(input.consent!==true)throw Error('请先确认收款码为本人所有并同意用于结算审核');
      if(!Number.isSafeInteger(event.expectedVersion)||event.expectedVersion<0||!/^[a-zA-Z0-9_-]{10,64}$/.test(event.requestId||''))throw Error('收款资料请求无效');
      const modes={};const decoded={};
      for(const c of channels){
        const v=input[c];if(!v||!['keep','replace','remove'].includes(v.mode))throw Error('收款码操作无效');
        modes[c]=v.mode;if(v.mode==='replace')decoded[c]=decode(v.base64);
      }
      const fingerprint=crypto.createHash('sha256').update(JSON.stringify({realName,phone,version:event.expectedVersion,modes,images:channels.map(c=>decoded[c]?crypto.createHash('sha256').update(decoded[c].buffer).digest('hex'):'')})).digest('hex');
      const replay=r=>r?.requestId===event.requestId&&r.fingerprint===fingerprint;
      if(replay(current))return publicRecord(current);
      if(current?.requestId===event.requestId)throw Error('收款资料请求内容已变化，请刷新');
      if((current?.version||0)!==event.expectedVersion)throw Error('收款资料已变化，请刷新后提交');
      if(!channels.some(c=>modes[c]==='replace'||(modes[c]==='keep'&&current?.[c+'File'])))throw Error('收款码至少提交微信或支付宝其中一种');
      const uploaded={},oldFiles=[];let saved;
      try{
        for(const c of channels)if(decoded[c]){
          const cloudPath='payout/'+crypto.createHash('sha256').update(openid).digest('hex')+'/'+crypto.randomBytes(16).toString('hex')+'.'+decoded[c].ext;
          const result=await cloud.uploadFile({cloudPath,fileContent:decoded[c].buffer});if(!result.fileID)throw Error('收款码上传失败');uploaded[c]=result.fileID;
        }
        saved=await db.runTransaction(async tx=>{
          const worker=await employee(tx,openid,'worker'),ref=tx.collection('club_payout_profiles').doc(openid),old=await read(ref);
          if(replay(old))return old;
          if((old?.version||0)!==event.expectedVersion)throw Error('收款资料已变化，请刷新后提交');
          const wallet=await read(tx.collection('club_worker_wallets').doc(openid));
          if(wallet?.frozen>0)throw Error('收款资料在提现处理中暂不可修改');
          const files={};for(const c of channels){files[c+'File']=modes[c]==='keep'?(old?.[c+'File']||''):modes[c]==='replace'?uploaded[c]:'';if(old?.[c+'File']&&old[c+'File']!==files[c+'File'])oldFiles.push(old[c+'File']);}
          const now=new Date().toISOString(),version=(old?.version||0)+1;
          const data={...files,workerName:worker.name||'打手',realName,phone,version,status:'pending',reviewReason:'',reviewedAt:'',reviewedBy:'',submittedAt:now,updatedAt:now,consentedAt:now,verification:'manual',phoneVerified:false,requestId:event.requestId,fingerprint,history:[...(old?.history||[]),{at:now,action:'submit',actor:openid,version}]};
          await ref.set({data});return {_id:openid,...data};
        });
      }catch(e){
        // A commit response can be lost: never delete a code that was attached successfully.
        let latest;try{latest=await read(profiles.doc(openid));}catch(readError){throw e;}
        await cleanup(Object.values(uploaded).filter(f=>!channels.some(c=>latest?.[c+'File']===f)));
        if(replay(latest))return publicRecord(latest);throw e;
      }
      await cleanup([...oldFiles,...Object.values(uploaded).filter(f=>!channels.some(c=>saved[c+'File']===f))]);
      return publicRecord(saved);
    }
    if(event.action==='payoutReview'){
      if(role.role!=='admin')throw Error('需要管理权限');
      const reason=typeof event.reason==='string'?event.reason.trim():'';
      if(!['approved','rejected'].includes(event.decision)||reason.length<5||reason.length>200)throw Error('收款审核结果与说明无效（说明需 5 至 200 字）');
      if(event.decision==='approved'&&event.checked!==true)throw Error('请先核对本人姓名、手机号与收款账户');
      return db.runTransaction(async tx=>{
        await employee(tx,openid,'admin');await employee(tx,id,'worker');
        const ref=tx.collection('club_payout_profiles').doc(id),old=await read(ref);
        if(!old||old.status!=='pending'||old.version!==event.expectedVersion)throw Error('收款资料已变化，请刷新后审核');
        const now=new Date().toISOString(),data={status:event.decision,version:old.version+1,reviewReason:reason,reviewedBy:openid,reviewedAt:now,updatedAt:now,history:[...(old.history||[]),{at:now,action:event.decision,actor:openid,version:old.version+1,reason,checked:event.checked===true}]};
        await ref.update({data});return publicRecord({...old,...data});
      });
    }
    throw Error('未知收款资料操作');
  };
};
