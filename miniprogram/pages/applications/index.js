const api=require('../../lib/orders');
Page({
 data:{items:[],status:'pending',tabs:[{id:'pending',name:'资料初审'},{id:'assessing',name:'待考核'},{id:'approved',name:'已通过'},{id:'rejected',name:'已退回'}],loading:true,busy:false,error:'',actionError:'',requestId:'',failedAction:'',page:0,hasMore:false},
 onShow(){this.refresh();},
 async refresh(){this.setData({page:0,items:[],hasMore:false});await this.load(false);},
 async load(append){const ticket=this.ticket=(this.ticket||0)+1;this.setData({loading:true,error:''});const page=append?this.data.page+1:0;try{const result=await api.applicationList(this.data.status,page);if(ticket!==this.ticket)return;this.setData({items:append?this.data.items.concat(result.items):result.items,hasMore:result.hasMore,page});}catch(e){if(ticket===this.ticket)this.setData({error:e.message});}finally{if(ticket===this.ticket)this.setData({loading:false});}},
 more(){if(!this.data.loading&&this.data.hasMore)this.load(true);},
 select(e){if(this.data.busy)return;this.setData({status:e.currentTarget.dataset.id,actionError:'',requestId:'',failedAction:''});this.refresh();},
 reportError(err,action){this.setData({actionError:err.message||'操作结果未确认，请刷新列表查看',requestId:err.requestId||'',failedAction:action});},
 copyError(){if(this.data.actionError)wx.setClipboardData({data:this.data.failedAction+'\n'+this.data.actionError+(this.data.requestId?'\n请求 ID：'+this.data.requestId:'')});},
 schedule(e){
   if(this.data.busy||this.data.loading)return;const item=this.data.items.find(i=>i._id===e.currentTarget.dataset.id);if(!item||!['pending','assessing'].includes(item.status))return;
   this.setData({busy:true,actionError:'',requestId:'',failedAction:''});wx.showModal({title:item.status==='assessing'?'重新安排试打考核':'初审通过 · 安排试打',content:'请先与申请人约定时间、考核方式和内容；本操作不会开通抢单权限。',editable:true,placeholderText:'试打时间、联系方式和考核要求（5—200 字）',success:async r=>{try{if(r.confirm){await api.scheduleAssessment(item._id,r.content,item.version||'',item.assessment?.id||'');this.setData({status:'assessing'});await this.refresh();wx.showToast({title:'已安排试打考核',icon:'success'});}}catch(err){this.reportError(err,'scheduleAssessment');}finally{this.setData({busy:false});}},fail:()=>this.setData({busy:false})});
 },
 review(e){
   if(this.data.busy||this.data.loading)return;const {id,decision}=e.currentTarget.dataset,item=this.data.items.find(i=>i._id===id);
   if(!item||!['approved','rejected'].includes(decision)||!['pending','assessing'].includes(item.status)||(decision==='approved'&&item.status!=='assessing'))return;
   this.setData({busy:true,actionError:'',requestId:'',failedAction:''});wx.showModal({title:decision==='approved'?'考核通过并开通打手权限？':item.status==='assessing'?'考核不通过':'退回补充资料',content:decision==='approved'?'确认试打已完成，并在结果说明中记录考核表现。':'填写具体原因，申请人可补充资料后重新申请。',editable:true,placeholderText:'考核表现或退回原因（5—200 字）',success:async r=>{try{if(r.confirm){await api.reviewApplication(id,decision,r.content,item.version||'',item.assessment?.id||'');await this.refresh();}}catch(err){this.reportError(err,'reviewApplication');}finally{this.setData({busy:false});}},fail:()=>this.setData({busy:false})});
 }
});

