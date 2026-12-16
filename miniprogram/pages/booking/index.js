const catalog=require('../../lib/catalog'),orders=require('../../lib/orders');
const wallet=require('../../lib/wallet');
const products=require('../../lib/products');
Page({
  data:{loading:true,error:'',currencyName:wallet.currencyName,service:null,hours:1,totalText:'',platforms:catalog.platforms,platform:catalog.platforms[0],slots:catalog.slots,slot:'',date:'',today:orders.dateKey(),nickname:'',gameId:'',note:'',consent:false,submitting:false,requestId:'',designate:false,preferredWorker:null,workerOptions:[],workerPage:-1,workerMore:false,workerLoading:false,workerError:''},
  onLoad(query){this.productId=query.id;const hours=Number(query.hours);this.setData({hours:Number.isInteger(hours)?Math.max(1,Math.min(4,hours)):1});},
  onShow(){if(!this.data.submitting)return this.refresh();},
  onUnload(){this.workerTicket=(this.workerTicket||0)+1;},
  async refresh(){
    const ticket=this.ticket=(this.ticket||0)+1,previous=this.data.service;this.setData({loading:true,error:'',service:null});
    try{const service=await products.get(this.productId);if(ticket!==this.ticket)return;const hours=service.pricing==='hour'?this.data.hours:1;
      this.setData({hours,service:{...service,priceText:wallet.coinText(service.price)},totalText:wallet.coinText(service.price*hours),...(previous&&previous.version!==service.version?{consent:false}:{} )});
    }catch(e){if(ticket===this.ticket)this.setData({error:e.message});}
    finally{if(ticket===this.ticket)this.setData({loading:false});}
  },
  input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});},
  platformChange(e){this.setData({platform:catalog.platforms[Number(e.detail.value)]});},
  dateChange(e){this.setData({date:e.detail.value});},slotChange(e){this.setData({slot:catalog.slots[Number(e.detail.value)]});},
  changeHours(e){if(!this.data.service||this.data.service.pricing!=='hour')return;const hours=Math.min(4,Math.max(1,this.data.hours+Number(e.currentTarget.dataset.delta)));this.setData({hours,totalText:wallet.coinText(this.data.service.price*hours)});},
  consentChange(e){this.setData({consent:e.detail.value.includes('agree')});},
  async chooseMode(e){
    if(this.data.submitting||!this.data.service||this.data.service.soldOut)return;
    const designate=e.currentTarget.dataset.mode==='designate';
    if(!!this.data.designate===designate)return;
    this.workerTicket=(this.workerTicket||0)+1;
    this.setData({designate,preferredWorker:null,workerOptions:[],workerPage:-1,workerMore:true,workerLoading:false,workerError:''});
    if(designate)await this.moreWorkers();
  },
  async moreWorkers(){
    if(!this.data.designate||this.data.workerLoading||!this.data.workerMore||this.data.submitting)return;
    const ticket=this.workerTicket,page=this.data.workerPage+1;
    this.setData({workerLoading:true,workerError:''});
    try{
      const result=await orders.bookingWorkers(this.productId,page);
      if(ticket!==this.workerTicket)return;
      const seen=new Set(this.data.workerOptions.map(worker=>worker.id));
      this.setData({workerOptions:this.data.workerOptions.concat(result.items.filter(worker=>!seen.has(worker.id))),workerPage:page,workerMore:result.hasMore});
    }catch(error){
      if(ticket===this.workerTicket)this.setData({workerError:error.message||'暂时无法读取打手'});
    }finally{
      if(ticket===this.workerTicket)this.setData({workerLoading:false});
    }
  },
  chooseWorker(e){
    if(!this.data.designate||this.data.submitting)return;
    const worker=this.data.workerOptions.find(item=>item.id===e.currentTarget.dataset.id);
    if(worker)this.setData({preferredWorker:worker});
  },
  async submit(e){
    if(this.data.submitting||this.data.loading||!this.data.service||this.data.service.soldOut)return;
    const fields=e?.detail?.value;
    if(fields)this.setData({nickname:String(fields.nickname||''),gameId:String(fields.gameId||''),note:String(fields.note||''),consent:Array.isArray(fields.consent)&&fields.consent.includes('agree')});
    const gameId=String(this.data.gameId||'').trim();
    if(!gameId||gameId.length>64||/[\s\u0000-\u001f\u007f\u200b-\u200f\ufeff]/.test(gameId)){wx.showToast({title:'请填写游戏 ID（1–64 位，不含空格）',icon:'none'});return;}
    if(this.data.designate&&!this.data.preferredWorker){wx.showToast({title:'请选择一位打手，或切换为不指定',icon:'none'});return;}
    this.setData({gameId});
    this.setData({submitting:true});
    const requestId=this.data.requestId||`${Date.now().toString(36)}_${Math.random().toString(36).slice(2,14)}`;
    this.setData({requestId});
    try{
      const order=await orders.create({...this.data,serviceId:this.data.service.id,productVersion:this.data.service.version,requestId,preferredWorkerId:this.data.preferredWorker?.id});
      wx.redirectTo({url:'/pages/detail/index?id='+order.id});
    }catch(e){
      this.setData({submitting:false});
      if(/商品/.test(e.message)){this.setData({consent:false,requestId:''});await this.refresh();}
      if(/^陪玩|^你在该时段/.test(e.message))this.setData({requestId:''});
      wx.showToast({title:e.message,icon:'none'});
    }
  }
});
