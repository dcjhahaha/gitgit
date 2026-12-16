const CONFIRMATION_MS=24*60*60*1000;
function start(submission){
  const started=Date.parse(submission.reviewedAt);
  if(submission.status!=='approved'||!submission.id||!Number.isFinite(started))throw Error('完结审核时间无效');
  return {confirmationPolicyVersion:1,confirmationSubmissionId:submission.id,confirmationStartedAt:new Date(started).toISOString(),confirmationDeadline:new Date(started+CONFIRMATION_MS).toISOString()};
}
function due(order,now){
  const submission=order?.completionSubmission;
  if(order?.status!=='review'||order.confirmationPolicyVersion!==1||submission?.status!=='approved'||!submission.files?.length||submission.id!==order.confirmationSubmissionId)return false;
  const reviewed=Date.parse(submission.reviewedAt),started=Date.parse(order.confirmationStartedAt),deadline=Date.parse(order.confirmationDeadline);
  return Number.isFinite(reviewed)&&started===reviewed&&deadline===started+CONFIRMATION_MS&&deadline<=now;
}
module.exports=(db,scheduling,settlement)=>{
  async function complete(id){
    return db.runTransaction(async tx=>{
      const ref=tx.collection('club_orders').doc(id);
      let order;try{order=(await ref.get()).data;}catch(e){if(/not exist|not found|-502005/i.test(String(e.message)))return false;throw e;}
      // Recheck inside the transaction: an aftercare request or manual confirmation wins if already committed.
      const now=Date.now();if(!due(order,now))return false;
      const stamp=new Date(now).toISOString();
      const workerSettlement=settlement?await settlement.credit(tx,{...order,_id:id},stamp):null;
      await scheduling.release(tx,order.assignedOpenid,id);
      const text='客服审核通过后满 24 小时，老板未确认且未申请售后，系统自动完成订单';
      await ref.update({data:{status:'completed',completedAt:stamp,completionMethod:'timeout',updatedAt:stamp,...(workerSettlement?{workerSettlement}:{}),history:[...(order.history||[]),{at:stamp,text:text+(workerSettlement?'，打手收入已入账':'，无钱包入账'),actorType:'system',operation:'auto_complete',previousStatus:'review',submissionId:order.confirmationSubmissionId}]}});
      return true;
    });
  }
  async function sweep(){
    const stamp=new Date().toISOString();
    const result=await db.collection('club_orders').where({status:'review',confirmationPolicyVersion:1,confirmationDeadline:db.command.lte(stamp)}).orderBy('confirmationDeadline','asc').orderBy('_id','asc').limit(100).get();
    const summary={scanned:result.data.length,completed:0,skipped:0,failed:0,batchFull:result.data.length===100};
    for(const order of result.data){
      try{if(await complete(order._id))summary.completed++;else summary.skipped++;}
      catch(e){summary.failed++;console.error('auto completion order failed',order._id,e);}
    }
    console.log('auto completion sweep',summary);
    if(summary.skipped)console.warn('Check overdue orders with invalid or concurrently changed confirmation records.');
    if(summary.failed)throw Error('Auto completion batch had transaction failures; retry required');
    return summary;
  }
  return {start,complete,sweep};
};
module.exports.due=due;
module.exports.CONFIRMATION_MS=CONFIRMATION_MS;
