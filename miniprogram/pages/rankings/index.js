const api=require('../../lib/orders');
Page({
  data:{category:'all',tabs:[{id:'all',label:'总榜'},{id:'wen',label:'文官榜'},{id:'wu',label:'武官榜'}],items:[],loading:true,error:''},
  onShow(){this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  async refresh(){const ticket=this.ticket=(this.ticket||0)+1;this.setData({loading:true,error:'',items:[]});try{const result=await api.rankings(this.data.category);if(ticket!==this.ticket)return;this.setData({items:result.items});}catch(e){if(ticket===this.ticket)this.setData({error:e.message||'排行榜加载失败，请重试'});}finally{if(ticket===this.ticket)this.setData({loading:false});}},
  select(e){const category=e.currentTarget.dataset.id;if(this.data.tabs.some(t=>t.id===category)){this.setData({category});this.refresh();}},
  browse(){wx.switchTab({url:'/pages/categories/index'});}
});
