const api=require('../../lib/orders');
Page({
  data:{loading:true,busy:false,error:'',application:null,types:['文官','武官','文官和武官'],category:'文官',name:'',contact:'',experience:'',consent:false},
  onShow(){this.refresh();},
  async refresh(){this.setData({loading:true,error:''});try{const application=await api.myApplication();this.setData({application});if(application?.status==='rejected')this.setData({name:application.name,contact:application.contact,category:application.category,experience:application.experience});}catch(e){this.setData({error:e.message});}finally{this.setData({loading:false});}},
  input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});},
  categoryChange(e){this.setData({category:this.data.types[Number(e.detail.value)]});},
  consentChange(e){this.setData({consent:e.detail.value.includes('agree')});},
  async submit(){if(this.data.busy)return;if(!this.data.consent){wx.showToast({title:'请先同意入驻资料说明',icon:'none'});return;}this.setData({busy:true});try{await api.applyWorker({name:this.data.name,contact:this.data.contact,category:this.data.category,experience:this.data.experience,consent:this.data.consent});await this.refresh();}catch(e){wx.showToast({title:e.message,icon:'none'});}finally{this.setData({busy:false});}},
  desk(){wx.redirectTo({url:'/pages/desk/index'});}
});

