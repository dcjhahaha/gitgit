async function call(action,data={}){
  if(!getApp().globalData.cloudReady)throw Error('请先配置云开发环境 ID');
  const reply=await wx.cloud.callFunction({name:'clubService',data:{action,...data}});
  const result=reply.result;
  if(!result?.ok){
    const error=Error(result?.error||'暂时无法确认结果，请重试');
    error.rejected=/^提现|^需要/.test(result?.error||'');
    throw error;
  }
  return result.data;
}

module.exports={
  identity:()=>call('myStatus'),
  wallet:()=>call('workerWallet'),
  income:page=>call('workerSettlements',{page}),
  withdrawals:(page,status)=>call('withdrawList',{page,status}),
  submit:input=>call('withdrawSubmit',input),
  review:(id,operation,expectedVersion,note)=>call('withdrawReview',{id,operation,expectedVersion,note})
};
