async function call(action,data={}){
  if(!getApp().globalData.cloudReady)throw Error('请先配置云开发环境 ID');
  const result=await wx.cloud.callFunction({name:'clubService',data:{action,...data}});
  if(!result.result?.ok)throw Error(result.result?.error||'商品服务暂不可用，请稍后重试');
  return result.result.data;
}
const list=(category='全部',page=0,scope='public',storeTag='')=>call('productList',{category,page,scope,...(storeTag?{storeTag}:{})});
const get=(id,scope='public')=>call('productGet',{id,scope});
const save=(id,input,expectedVersion,requestId)=>call('productSave',{id,input,expectedVersion,requestId});
const initialize=()=>call('productInitialize');
const upload=(id,base64,expectedVersion)=>call('productImageUpload',{id,base64,expectedVersion});
const removeImage=(id,expectedVersion)=>call('productImageRemove',{id,expectedVersion});
module.exports={list,get,save,initialize,upload,removeImage};
