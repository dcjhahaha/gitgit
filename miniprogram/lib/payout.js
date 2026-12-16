const {beijingTime}=require('./time');
const labels={pending:'待人工审核',approved:'人工审核通过',rejected:'已退回补充'};
function decorate(r){return r?{...r,statusLabel:labels[r.status]||r.status,updatedText:beijingTime(r.updatedAt)}:null;}
async function call(action,data={}){
  if(!getApp().globalData.cloudReady)throw Error('请先配置云开发环境 ID');
  const result=(await wx.cloud.callFunction({name:'clubService',data:{action,...data}})).result;
  if(!result?.ok)throw Error(result?.error||'收款资料服务暂不可用');return result.data;
}
module.exports={
  get:async id=>decorate(await call('payoutGet',id?{id}:{})),
  submit:async(input,expectedVersion,requestId)=>decorate(await call('payoutSubmit',{input,expectedVersion,requestId})),
  image:(id,channel,expectedVersion)=>call('payoutImage',{id,channel,expectedVersion}),
  list:async(status,page)=>{const r=await call('payoutList',{status,page});return {...r,items:r.items.map(decorate)};},
  review:async(id,decision,reason,expectedVersion,checked)=>decorate(await call('payoutReview',{id,decision,reason,expectedVersion,checked}))
};
