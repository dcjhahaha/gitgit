const orders=require('../../lib/orders');
Page({
  data:{filter:'all',filters:[{id:'all',name:'全部'},{id:'active',name:'进行中'},{id:'waiting',name:'待接单'},{id:'serving',name:'服务中'},{id:'settlement',name:'待结单'},{id:'review',name:'待确认'},{id:'completed',name:'已结束'},{id:'aftercare',name:'售后'}],items:[],page:0,hasMore:false,loading:false,loadingMore:false,error:'',moreError:''},
  onShow(){const pending=getApp().globalData.orderFilter;if(this.data.filters.some(f=>f.id===pending))this.setData({filter:pending});delete getApp().globalData.orderFilter;this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  onReachBottom(){this.more();},
  async refresh(){
    const request=this.request=(this.request||0)+1;
    this.setData({loading:true,loadingMore:false,error:'',moreError:'',items:[],page:0,hasMore:false});
    try{const result=await orders.customerPage(this.data.filter,0);if(request!==this.request)return;this.setData({items:result.items,hasMore:result.hasMore});}
    catch(e){if(request===this.request)this.setData({error:e.message});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  async more(){
    if(this.data.loading||this.data.loadingMore||!this.data.hasMore)return;
    const request=this.request,page=this.data.page+1;
    this.setData({loadingMore:true,moreError:''});
    try{const result=await orders.customerPage(this.data.filter,page);if(request!==this.request)return;
      const seen=new Set(this.data.items.map(o=>o.id));
      this.setData({items:this.data.items.concat(result.items.filter(o=>!seen.has(o.id))),page,hasMore:result.hasMore});
    }catch(e){if(request===this.request)this.setData({moreError:e.message});}
    finally{if(request===this.request)this.setData({loadingMore:false});}
  },
  select(e){this.setData({filter:e.currentTarget.dataset.id});this.refresh();},
  open(e){wx.navigateTo({url:'/pages/detail/index?id='+e.currentTarget.dataset.id});},
  browse(){wx.switchTab({url:'/pages/home/index'});}
});

