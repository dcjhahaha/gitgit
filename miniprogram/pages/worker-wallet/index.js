const api=require('./api');
const payout=require('../../lib/payout');
const {coinText}=require('../../lib/wallet');
const {beijingTime}=require('../../lib/time');
const statuses={pending:'待审核',approved:'待打款',paying:'打款处理中',paid:'已打款',rejected:'已驳回'};
const channelLabels={wechat:'微信',alipay:'支付宝'};
const storageKey=openid=>'club.withdrawPending:'+openid;
const validPending=request=>Number.isSafeInteger(request?.amount)&&request.amount>0&&
  Object.prototype.hasOwnProperty.call(channelLabels,request.channel)&&/^wd_[0-9]+_[a-z0-9]+$/.test(request.requestId);

Page({
  data:{manage:false,tab:'income',tabs:[],wallet:null,rows:[],loading:false,loadingMore:false,error:'',walletError:'',page:0,hasMore:false,busy:false,amount:'',channel:'',channels:[],retrySubmit:false},
  onLoad(query={}){
    const manage=query.mode==='review';
    if(manage)wx.setNavigationBarTitle({title:'打手提现审核'});
    const entries=manage?Object.entries(statuses):[['income','入账明细'],['withdrawals','提现记录']];
    this.setData({manage,tab:entries[0][0],tabs:entries.map(([id,label])=>({id,label}))});
  },
  onUnload(){this.ticket=(this.ticket||0)+1;this.unloaded=true;},
  onShow(){if(!this.data.busy)return this.refresh();},
  async onPullDownRefresh(){try{if(!this.data.busy)await this.refresh();}finally{wx.stopPullDownRefresh();}},
  onReachBottom(){return this.more();},
  async refresh(){
    const ticket=this.ticket=(this.ticket||0)+1;
    const {manage}=this.data;
    this.setData({rows:[],page:0,loading:true,loadingMore:false,error:'',walletError:'',hasMore:false});
    try{
      const [list,balance]=await Promise.allSettled([this.load(0,ticket),...(manage?[]:[this.loadWallet(ticket)])]);
      if(ticket!==this.ticket)return;
      if(list.status==='rejected')this.setData({error:list.reason.message||'明细加载失败，请重试'});
      if(balance?.status==='rejected'){
        this.owner='';
        this.pending=null;
        this.setData({wallet:null,channels:[],channel:'',amount:'',retrySubmit:false,walletError:balance.reason.message||'余额加载失败，请重试'});
      }
    }
    finally{if(ticket===this.ticket)this.setData({loading:false});}
  },
  async loadWallet(ticket){
    const [wallet,identity]=await Promise.all([api.wallet(),api.identity()]);
    if(ticket!==this.ticket)return;
    if(identity.role!=='worker'||!identity.openid)throw Error('需要打手权限');
    const sameOwner=this.owner===identity.openid;
    this.owner=identity.openid;
    const request=wx.getStorageSync(storageKey(this.owner));
    const pending=validPending(request)?request:null;
    this.pending=pending;
    const channels=wallet.channels.map(id=>({id,label:channelLabels[id]}));
    const amounts={availableText:coinText(wallet.available),frozenText:coinText(wallet.frozen),earnedText:coinText(wallet.earned),paidText:coinText(wallet.paidOut)};
    const choice=sameOwner&&wallet.channels.includes(this.data.channel)?this.data.channel:wallet.channels[0]||'';
    this.setData({wallet:{...wallet,...amounts},channels,channel:pending?.channel||choice,
      retrySubmit:!!pending,amount:pending?(pending.amount/100).toFixed(2):sameOwner?this.data.amount:''});
  },
  async load(page,ticket){
    const {manage,tab}=this.data;
    const result=await (tab==='income'?api.income(page):api.withdrawals(page,manage?tab:undefined));
    if(ticket!==this.ticket)return;
    const rows=result.items.map(row=>({...row,at:beijingTime(row.createdAt),amountText:coinText(row.amounts?.net??row.amount),statusLabel:statuses[row.status]||'',channelLabel:channelLabels[row.channel]||'',feeText:coinText(row.amounts?.fee),grossText:coinText(row.amounts?.gross)}));
    const current=page?this.data.rows:[];
    const seen=new Set(current.map(row=>row.id));
    this.setData({rows:current.concat(rows.filter(row=>!seen.has(row.id))),hasMore:result.hasMore,page});
  },
  async more(){
    if(this.data.loading||this.data.loadingMore||!this.data.hasMore||this.data.busy)return;
    const ticket=this.ticket;
    this.setData({loadingMore:true,error:''});
    try{await this.load(this.data.page+1,ticket);}
    catch(error){if(ticket===this.ticket)this.setData({error:error.message||'加载失败，请重试'});}
    finally{if(ticket===this.ticket)this.setData({loadingMore:false});}
  },
  select(e){
    const tab=e.currentTarget.dataset.id;
    if(!this.data.busy&&tab!==this.data.tab&&this.data.tabs.some(item=>item.id===tab)){this.setData({tab});return this.refresh();}
  },
  amountInput(e){if(!this.pending&&!this.data.busy)this.setData({amount:e.detail.value});},
  selectChannel(e){
    const channel=e.currentTarget.dataset.id;
    if(!this.pending&&!this.data.busy&&this.data.channels.some(item=>item.id===channel))this.setData({channel});
  },
  profile(){wx.navigateTo({url:'/pages/payout/index'});},
  async submit(){
    if(this.data.manage||this.data.busy||this.data.loading||!this.owner)return;
    const key=storageKey(this.owner);
    let request;
    try{
      const stored=wx.getStorageSync(key);
      if(validPending(stored)&&stored.requestId!==this.pending?.requestId){
        this.pending=stored;
        this.setData({amount:(stored.amount/100).toFixed(2),channel:stored.channel,retrySubmit:true});
        wx.showToast({title:'请先确认上一次提现申请',icon:'none'});return;
      }
      request=validPending(stored)?stored:this.pending;
      if(!request){
        const amount=this.data.amount.trim();
        if(!/^\d{1,10}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0||!this.data.channels.some(item=>item.id===this.data.channel)){
          wx.showToast({title:'请输入提现金额并选择收款方式',icon:'none'});return;
        }
        request={amount:Math.round(Number(amount)*100),channel:this.data.channel,requestId:'wd_'+Date.now()+'_'+Math.random().toString(36).slice(2,12)};
      }
      wx.setStorageSync(key,request);
    }catch{
      wx.showToast({title:'暂时无法保存提现请求，请重试',icon:'none'});return;
    }
    this.pending=request;
    this.setData({busy:true});
    try{
      await api.submit(request);
      this.clearPending(key,request);
      if(this.unloaded)return;
      this.setData({amount:'',retrySubmit:false,tab:'withdrawals'});
      await this.refresh();
      if(!this.unloaded)wx.showToast({title:'已提交审核',icon:'success'});
    }catch(error){
      if(error.rejected)this.clearPending(key,request);
      if(this.unloaded)return;
      this.setData({retrySubmit:!!this.pending});
      wx.showToast({title:this.pending?'请重试确认同一笔申请':error.message,icon:'none'});
    }finally{if(!this.unloaded)this.setData({busy:false});}
  },
  clearPending(key,request){
    try{if(wx.getStorageSync(key)?.requestId===request.requestId)wx.removeStorageSync(key);}catch{}
    this.pending=null;
  },
  async showCode(e){
    const row=this.data.rows.find(item=>item.id===e.currentTarget.dataset.id);
    if(this.data.busy||!this.data.manage||!row||row.status!=='paying'||!row.canPay)return;
    this.setData({busy:true});
    try{
      const {url}=await payout.image(row.profileId,row.channel,row.profileVersion);
      await wx.previewImage({urls:[url]});
    }catch(error){wx.showToast({title:error.message||'收款码读取失败',icon:'none'});}
    finally{this.setData({busy:false});}
  },
  review(e){
    if(!this.data.manage||this.data.busy)return;
    const {id,action}=e.currentTarget.dataset;
    const row=this.data.rows.find(item=>item.id===id);
    if(!row)return;
    const forms={
      approve:{title:'通过提现审核？',content:'通过后进入待打款，余额继续冻结。'},
      reject:{title:'驳回提现',editable:true,placeholderText:'填写原因，至少 5 字'},
      claim:{title:'领取打款处理？',content:'领取后仅你可以确认打款。请核对金额和收款码，再通过线下渠道转账。'},
      release:{title:'确认尚未打款',editable:true,placeholderText:'填写未打款原因，至少 5 字'},
      paid:{title:'登记已打款',editable:true,placeholderText:'填写已完成转账的交易流水号'}
    };
    if(!Object.prototype.hasOwnProperty.call(forms,action))return;
    this.setData({busy:true});
    wx.showModal({...forms[action],success:async result=>{
      try{
        if(!result.confirm)return;
        await api.review(row.id,action,row.version,result.content||'');
        if(action==='claim')this.setData({tab:'paying'});
        await this.refresh();
      }catch(error){wx.showToast({title:error.message||'操作结果待确认，请刷新',icon:'none'});}
      finally{this.setData({busy:false});}
    },fail:()=>this.setData({busy:false})});
  }
});
