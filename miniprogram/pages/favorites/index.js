const favorites=require('../../lib/product-favorites');
const products=require('../../lib/products');
const wallet=require('../../lib/wallet');
const pageSize=12;

Page({
  data:{items:[],loading:false,error:'',hasMore:false},
  onShow(){
    this.generation=(this.generation||0)+1;
    try{
      this.ids=[...new Set(favorites.getIds())];
      this.offset=0;
      this.setData({items:[],loading:false,error:'',hasMore:this.ids.length>0});
      return this.more();
    }catch{
      this.setData({items:[],loading:false,error:'暂时无法读取本机收藏',hasMore:false});
    }
  },
  async onPullDownRefresh(){try{await this.onShow();}finally{wx.stopPullDownRefresh();}},
  async more(){
    if(this.data.loading||!this.data.hasMore)return;
    const generation=this.generation;
    const ids=this.ids.slice(this.offset,this.offset+pageSize);
    this.setData({loading:true});
    const results=await Promise.allSettled(ids.map(id=>products.get(id)));
    if(generation!==this.generation)return;
    const items=results.map((result,i)=>result.status==='fulfilled'
      ? {...result.value,coinText:wallet.coinText(result.value.price)}
      : {id:ids[i],unavailable:true});
    this.offset+=ids.length;
    this.setData({items:this.data.items.concat(items),loading:false,hasMore:this.offset<this.ids.length});
  },
  open(e){
    const id=e.currentTarget.dataset.id;
    if(this.data.items.some(item=>item.id===id&&!item.unavailable))wx.navigateTo({url:'/pages/product/index?id='+encodeURIComponent(id)});
  },
  remove(e){
    const id=e.currentTarget.dataset.id;
    try{
      if(favorites.has(id))favorites.toggle(id);
      this.setData({items:this.data.items.filter(item=>item.id!==id)});
    }catch{wx.showToast({title:'暂时无法移除收藏',icon:'none'});}
  },
  browse(){wx.switchTab({url:'/pages/categories/index'});}
});
