const products=require('../../lib/products');
const orders=require('../../lib/orders');
const images=require('../../lib/evidence');
function cents(text){if(!/^(0|[1-9]\d{0,5})(\.\d{1,2})?$/.test(String(text).trim()))throw Error('价格请填写最多两位小数的金额');const [a,b='']=String(text).trim().split('.');const result=Number(a)*100+Number(b.padEnd(2,'0'));if(result<1)throw Error('价格至少 0.01 币');return result;}
Page({
 data:{id:'',version:0,loading:true,busy:false,error:'',ready:false,name:'',subtitle:'',description:'',priceText:'',pricing:'hour',types:['文官 · 按小时','武官 · 按单'],sortOrder:'0',tagsText:'',active:false,imageUrl:'',hasImage:false},
 onLoad(query){this.setData({id:query.id||''});return this.refresh();},
 fill(p){this.setData({id:p.id,version:p.version,name:p.name,subtitle:p.subtitle,description:p.description,priceText:Number.isSafeInteger(p.price)?(p.price/100).toFixed(2):'',pricing:p.pricing,sortOrder:String(p.sortOrder),tagsText:p.tags.join('、'),active:p.active,imageUrl:p.imageUrl,hasImage:p.hasImage});},
 async refresh(){if(this.data.busy)return;this.setData({loading:true,error:'',ready:false});try{if(this.data.id)this.fill(await products.get(this.data.id,'admin'));else if((await orders.myStatus()).role!=='admin')throw Error('需要管理权限');this.setData({ready:true});}catch(e){this.setData({error:e.message});}finally{this.setData({loading:false});}},
 input(e){const field=e.currentTarget.dataset.field;if(['name','subtitle','description','priceText','sortOrder','tagsText'].includes(field))this.setData({[field]:e.detail.value});},
 pricing(e){this.setData({pricing:Number(e.detail.value)===0?'hour':'package'});},
 active(e){this.setData({active:e.detail.value});},
 async save(){
   if(this.data.busy||!this.data.ready)return;
   this.setData({busy:true});
   try{const input={name:this.data.name,subtitle:this.data.subtitle,description:this.data.description,pricing:this.data.pricing,price:cents(this.data.priceText),sortOrder:Number(this.data.sortOrder),active:this.data.active,tags:this.data.tagsText.split(/[、,，]/).map(t=>t.trim()).filter(Boolean)};
     this.saveRequestId=this.saveRequestId||'product_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);
     this.fill(await products.save(this.data.id,input,this.data.version,this.saveRequestId));wx.showToast({title:'商品已保存',icon:'success'});
   }catch(e){wx.showToast({title:e.message,icon:'none'});if(/已被修改|新增请求已处理/.test(e.message))this.setData({error:e.message,ready:false});}
   finally{this.setData({busy:false});}
 },
 async imageAction(e){
   if(this.data.busy||!this.data.ready||!this.data.id)return;this.setData({busy:true});
   try{let result;if(e?.currentTarget?.dataset?.action==='remove')result=await products.removeImage(this.data.id,this.data.version);else{const chosen=await images.choose(1);if(!chosen.length)return;result=await products.upload(this.data.id,await images.base64(chosen[0]),this.data.version);}
     // Image changes save immediately; preserve any unsaved text fields in the editor.
     this.setData({version:result.version,imageUrl:result.imageUrl,hasImage:result.hasImage});wx.showToast({title:'封面已更新',icon:'success'});
   }catch(e){if(!/cancel/i.test(e.errMsg||''))wx.showToast({title:e.message||'图片上传失败',icon:'none'});if(/已被修改/.test(e.message||''))this.setData({error:e.message,ready:false});}
   finally{this.setData({busy:false});}
 }
});
