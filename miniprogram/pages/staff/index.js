const api=require('../../lib/orders');
Page({
 data:{items:[],page:0,hasMore:false,loading:true,loadingMore:false,error:'',moreError:'',busy:false},
 onShow(){this.refresh();},
 async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
 async refresh(){this.setData({items:[],page:0,hasMore:false});await this.load(false);},
 async load(append){
   const ticket=this.ticket=(this.ticket||0)+1,page=append?this.data.page+1:0;
   this.setData(append?{loadingMore:true,moreError:''}:{loading:true,loadingMore:false,error:'',moreError:''});
   try{const result=await api.staffList(page);if(ticket!==this.ticket)return;
     const items=append?this.data.items.concat(result.items):result.items;
     this.setData({items:items.filter((item,index)=>items.findIndex(o=>o.id===item.id)===index),page,hasMore:result.hasMore});
   }catch(e){if(ticket===this.ticket)this.setData(append?{moreError:e.message}:{error:e.message});}
   finally{if(ticket===this.ticket)this.setData({loading:false,loadingMore:false});}
 },
 more(){if(!this.data.loading&&!this.data.loadingMore&&this.data.hasMore)this.load(true);},
 onReachBottom(){this.more();},
 toggle(e){
   if(this.data.busy)return;
   const worker=this.data.items.find(w=>w.id===e.currentTarget.dataset.id);
   if(!worker||!worker.active)return;
   this.setData({busy:true});
   wx.showModal({title:worker.acceptingOrders?'暂停 '+worker.name+' 接新单？':'恢复 '+worker.name+' 接新单？',content:'现有任务可继续完成。操作会记录管理员、时间和原因。',editable:true,placeholderText:'填写原因（5—200 字）',success:async r=>{
     try{if(!r.confirm)return;await api.setWorkerAvailability(worker.id,!worker.acceptingOrders,worker.acceptingOrders,r.content);await this.refresh();wx.showToast({title:'接单状态已更新',icon:'success'});}
     catch(e){wx.showToast({title:e.message,icon:'none'});}
     finally{this.setData({busy:false});}
   },fail:()=>this.setData({busy:false})});
 }
});

