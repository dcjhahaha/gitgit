const retry=require('./upload-retry');
async function call(action,data={}){
  if(!getApp().globalData.cloudReady)throw Error('请先配置云开发环境 ID');
  const result=(await wx.cloud.callFunction({name:'clubService',data:{action,...data}})).result;
  if(!result?.ok)throw Error(result?.error||'资料服务暂时不可用');return result.data;
}
module.exports={get:()=>call('workerProfileGet'),save:(input,expectedVersion,requestId,onRetry)=>retry.onceMore(()=>call('workerProfileSave',{input,expectedVersion,requestId}),onRetry)};
