const products=require('../../lib/products');
const wallet=require('../../lib/wallet');
Page({
 data:{items:[],loading:true,loadingMore:false,busy:false,error:'',moreError:'',page:0,hasMore:false},
 onShow(){this.refresh();},
 async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
 async refresh(){const ticket=this.ticket=(this.ticket||0)+1;this.setData({loading:true,error:'',moreError:'',items:[],page:0,hasMore:false,loadingMore:false});try{const result=await products.list('全部',0,'admin');if(ticket===this.ticket)this.setData({items:result.items.map(i=>({...i,priceText:wallet.coinText(i.price)})),hasMore:result.hasMore});}catch(e){if(ticket===this.ticket)this.setData({error:e.message});}finally{if(ticket===this.ticket)this.setData({loading:false});}},
 async more(){if(this.data.loading||this.data.loadingMore||!this.data.hasMore)return;const ticket=this.ticket,page=this.data.page+1;this.setData({loadingMore:true,moreError:''});try{const result=await products.list('全部',page,'admin');if(ticket===this.ticket){const ids=new Set(this.data.items.map(i=>i.id));this.setData({items:this.data.items.concat(result.items.filter(i=>!ids.has(i.id)).map(i=>({...i,priceText:wallet.coinText(i.price)}))),hasMore:result.hasMore,page});}}catch(e){if(ticket===this.ticket)this.setData({moreError:e.message});}finally{if(ticket===this.ticket)this.setData({loadingMore:false});}},
 async initialize(){if(this.data.busy)return;this.setData({busy:true});try{const result=await products.initialize();wx.showToast({title:'已导入 '+result.added+' 个商品',icon:'none'});await this.refresh();}catch(e){wx.showToast({title:e.message,icon:'none'});}finally{this.setData({busy:false});}},
 add(){wx.navigateTo({url:'/pages/product-edit/index'});},
 edit(e){wx.navigateTo({url:'/pages/product-edit/index?id='+encodeURIComponent(e.currentTarget.dataset.id)});}
});
