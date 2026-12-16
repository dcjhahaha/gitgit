const api=require('../../lib/payout');
Page({
  data:{items:[],status:'pending',filters:[{id:'pending',name:'待审核'},{id:'approved',name:'已通过'},{id:'rejected',name:'已退回'}],loading:true,loadingMore:false,page:0,hasMore:false,error:''},
  onShow(){this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  refresh(){return this.load(false);},
  select(e){const status=e.currentTarget.dataset.status;if(!this.data.filters.some(f=>f.id===status))return;this.setData({status});return this.refresh();},
  async load(append){
    const request=this.request=(this.request||0)+1,page=append?this.data.page+1:0,status=this.data.status;
    this.setData(append?{loadingMore:true,error:''}:{loading:true,loadingMore:false,error:'',items:[],page:0,hasMore:false});
    try{const result=await api.list(status,page);if(request!==this.request)return;const items=append?this.data.items.concat(result.items):result.items;this.setData({items:items.filter((r,i)=>items.findIndex(v=>v.id===r.id)===i),hasMore:result.hasMore,page});}
    catch(e){if(request===this.request)this.setData({error:e.message});}finally{if(request===this.request)this.setData({loading:false,loadingMore:false});}
  },
  more(){if(!this.data.loading&&!this.data.loadingMore&&this.data.hasMore)return this.load(true);},
  onReachBottom(){this.more();},
  open(e){wx.navigateTo({url:'/pages/payout/index?id='+encodeURIComponent(e.currentTarget.dataset.id)});}
});
