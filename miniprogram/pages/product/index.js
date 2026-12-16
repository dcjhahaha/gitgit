const products=require('../../lib/products');
const wallet=require('../../lib/wallet');
const favorites=require('../../lib/product-favorites');
Page({
  data:{loading:true,currencyName:wallet.currencyName,service:null,hours:1,totalText:'',error:'',saved:false},
  onLoad(query){this.productId=query.id;},
  onShow(){
    try{this.setData({saved:favorites.has(this.productId)});}catch{}
    return this.refresh();
  },
  async refresh(){
    const ticket=this.ticket=(this.ticket||0)+1;this.setData({loading:true,error:'',service:null});
    try{const service=await products.get(this.productId);if(ticket!==this.ticket)return;
      const hours=service.pricing==='hour'?this.data.hours:1;
      this.setData({service:{...service,priceText:wallet.coinText(service.price)},hours,totalText:wallet.coinText(service.price*hours)});
    }catch(e){if(ticket===this.ticket)this.setData({error:e.message});}
    finally{if(ticket===this.ticket)this.setData({loading:false});}
  },
  changeHours(e){if(!this.data.service||this.data.service.pricing!=='hour')return;const hours=Math.max(1,Math.min(4,this.data.hours+Number(e.currentTarget.dataset.delta)));this.setData({hours,totalText:wallet.coinText(this.data.service.price*hours)});},
  toggleFavorite(){
    const id=this.data.service?.id;
    if(!id)return;
    try{this.setData({saved:favorites.toggle(id)});}
    catch{wx.showToast({title:'暂时无法保存收藏，请重试',icon:'none'});}
  },
  book(){if(this.data.service&&!this.data.service.soldOut)wx.navigateTo({url:'/pages/booking/index?id='+this.data.service.id+'&hours='+this.data.hours});},
  alternatives(){wx.switchTab({url:'/pages/categories/index'});},
  browse(){wx.switchTab({url:'/pages/home/index'});}
});

