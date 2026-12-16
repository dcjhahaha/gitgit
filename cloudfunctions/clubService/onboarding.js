const crypto=require('crypto');
module.exports = db => {
  async function read(ref) {
    try { return (await ref.get()).data || null; }
    catch(e) { if(/not exist|not found|does not exist|-502005/i.test(String(e.message)))return null;throw e; }
  }
  function text(value,max,label) {
    if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw Error('申请'+label+'需为 1 至 '+max+' 字');
    return value.trim();
  }
  return async (event,openid,role) => {
    const applications=db.collection('club_worker_applications');
    if(event.action==='myApplication')return read(applications.doc(openid));
    if(event.action==='applyWorker'){
      const input=event.input||{};
      const clean={name:text(input.name,24,'昵称'),contact:text(input.contact,20,'联系方式'),category:input.category,experience:text(input.experience,300,'擅长内容')};
      if(!/^(1\d{10}|[a-zA-Z][a-zA-Z0-9_-]{5,19})$/.test(clean.contact))throw Error('申请联系方式请填写手机号或微信号');
      if(!['文官','武官','文官和武官'].includes(clean.category))throw Error('申请服务类型无效');
      if(input.consent!==true)throw Error('申请前请同意资料用于入驻审核');
      await db.runTransaction(async tx=>{
        const employee=await read(tx.collection('club_staff_roles').doc(openid));
        if(employee)throw Error('申请账号已有员工记录，请联系管理员处理');
        const ref=tx.collection('club_worker_applications').doc(openid);
        const old=await read(ref);
        if(old&&old.status!=='rejected')throw Error('申请已提交，请勿重复申请');
        const now=new Date().toISOString();
        const version=crypto.randomBytes(16).toString('hex');
        await ref.set({data:{...clean,version,status:'pending',assessment:null,assessmentHistory:[...(old?.assessmentHistory||[]),...(old?.assessment?[old.assessment]:[])],createdAt:old?.createdAt||now,updatedAt:now,reviewReason:'',history:[...(old?.history||[]),{at:now,action:'submit',actor:openid,version}]}});
      });
      return read(applications.doc(openid));
    }
    if(role?.role!=='admin')throw Error('需要管理权限');
    if(event.action==='applicationList'){
      const page=Number(event.page||0);
      if(!Number.isSafeInteger(page)||page<0)throw Error('申请页码无效');
      if(!['pending','assessing','approved','rejected'].includes(event.status))throw Error('申请状态无效');
      const result=await applications.where({status:event.status}).orderBy('updatedAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
      return {items:result.data.slice(0,20),hasMore:result.data.length>20};
    }
    if(event.action==='scheduleAssessment'){
      const id=text(event.id,80,'编号'),instructions=text(event.instructions,200,'考核安排');
      if(instructions.length<5)throw Error('考核安排至少 5 字，请填写试打时间、方式和要求');
      await db.runTransaction(async tx=>{
        const ref=tx.collection('club_worker_applications').doc(id),application=await read(ref);
        if(!application||!['pending','assessing'].includes(application.status))throw Error('申请状态已变化，请刷新');
        if(event.expectedVersion!==(application.version||'')||(application.status==='assessing'&&event.expectedAssessmentId!==application.assessment?.id))throw Error('考核申请已变化，请刷新后操作');
        if(await read(tx.collection('club_staff_roles').doc(id)))throw Error('申请账号已有员工记录，请联系管理员处理');
        const now=new Date().toISOString(),assessment={id:crypto.randomBytes(16).toString('hex'),status:'scheduled',instructions,arrangedAt:now,arrangedBy:openid};
        // A fresh application has assessment:null. Plain objects are expanded into
        // nested updates by CloudBase, which cannot write children underneath null.
        await ref.update({data:{status:'assessing',assessment:db.command.set(assessment),assessmentHistory:[...(application.assessmentHistory||[]),...(application.assessment?[application.assessment]:[])],updatedAt:now,history:[...(application.history||[]),{at:now,action:'schedule_assessment',actor:openid,instructions,assessmentId:assessment.id}]}});
      });
      return {scheduled:true};
    }
    if(event.action==='reviewApplication'){
      const id=text(event.id,80,'编号');
      if(!['approved','rejected'].includes(event.decision))throw Error('审核结果无效');
      const reason=text(event.reason,200,'审核说明');
      if(reason.length<5)throw Error('审核说明至少 5 字');
      await db.runTransaction(async tx=>{
        const ref=tx.collection('club_worker_applications').doc(id);
        const application=await read(ref);
        if(!application||!['pending','assessing'].includes(application.status))throw Error('申请已处理或不存在，请刷新');
        if(event.decision==='approved'&&application.status!=='assessing')throw Error('考核尚未安排，不能直接开通打手权限');
        if(event.expectedVersion!==(application.version||''))throw Error('申请资料已更新，请刷新后审核');
        if(application.status==='assessing'&&(!application.assessment||application.assessment.status!=='scheduled'||event.expectedAssessmentId!==application.assessment.id))throw Error('考核安排已更新，请刷新后录入结果');
        const employee=tx.collection('club_staff_roles').doc(id);
        if(await read(employee))throw Error('申请账号已有员工记录，请联系管理员处理');
        const now=new Date().toISOString();
        const assessment=application.status==='assessing'?{...application.assessment,status:event.decision==='approved'?'passed':'failed',resultReason:reason,reviewedAt:now,reviewedBy:openid}:null;
        if(event.decision==='approved')await employee.set({data:{role:'worker',active:true,acceptingOrders:true,name:application.name,category:application.category,createdAt:now,approvedBy:openid,assessmentId:assessment.id,assessmentPassedAt:now}});
        await ref.update({data:{status:event.decision,assessment:db.command.set(assessment),reviewReason:reason,reviewedBy:openid,updatedAt:now,history:[...(application.history||[]),{at:now,action:event.decision,reason,actor:openid,assessmentId:assessment?.id||''}]}});
      });
      return {reviewed:true};
    }
    throw Error('未知入驻操作');
  };
};

