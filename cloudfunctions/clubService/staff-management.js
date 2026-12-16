module.exports=db=>async(event,openid,role)=>{
  if(role?.role!=='admin')throw Error('需要管理权限');
  const staff=db.collection('club_staff_roles');
  if(event.action==='staffList'){
    const page=Number(event.page||0);if(!Number.isSafeInteger(page)||page<0)throw Error('陪玩页码无效');
    const result=await staff.where({role:'worker'}).orderBy('_id','asc').skip(page*20).limit(21).get();
    return {items:result.data.slice(0,20).map(w=>({id:w._id,name:w.name||'未命名',category:w.category||'未标注',active:w.active===true,acceptingOrders:w.acceptingOrders!==false,availabilityReason:w.availabilityReason||'',updatedAt:w.availabilityUpdatedAt||''})),hasMore:result.data.length>20};
  }
  if(event.action==='setWorkerAvailability'){
    if(typeof event.id!=='string'||!event.id||event.id.length>80)throw Error('陪玩编号无效');
    if(typeof event.acceptingOrders!=='boolean'||typeof event.expectedAcceptingOrders!=='boolean')throw Error('陪玩接单状态无效');
    const reason=typeof event.reason==='string'?event.reason.trim():'';
    if(reason.length<5||reason.length>200)throw Error('陪玩管理说明需为 5 至 200 字');
    await db.runTransaction(async tx=>{
      const ref=tx.collection('club_staff_roles').doc(event.id);
      const worker=(await ref.get()).data;
      if(worker?.role!=='worker'||worker.active!==true)throw Error('陪玩账号未启用，无法调整接单状态');
      if((worker.acceptingOrders!==false)!==event.expectedAcceptingOrders)throw Error('陪玩接单状态已变化，请刷新');
      if(event.acceptingOrders===event.expectedAcceptingOrders)throw Error('陪玩接单状态未变化');
      const now=new Date().toISOString();
      await ref.update({data:{acceptingOrders:event.acceptingOrders,availabilityReason:reason,availabilityUpdatedAt:now,managementHistory:[...(worker.managementHistory||[]),{at:now,actor:openid,acceptingOrders:event.acceptingOrders,reason}]}});
    });
    return {updated:true};
  }
  throw Error('未知员工管理操作');
};

