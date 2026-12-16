const wallet=require('../../lib/wallet');
Page({
 data:{currencyName:wallet.currencyName,rate:wallet.coinsPerYuan,amounts:[50,100,200,500],selected:100,coinsText:wallet.coinText(10000),tab:'recharge'},
 select(e){const selected=Number(e.currentTarget.dataset.amount);if(!this.data.amounts.includes(selected))return;this.setData({selected,coinsText:wallet.coinText(selected*100)});},
 tab(e){this.setData({tab:e.currentTarget.dataset.tab});},
 browse(){wx.switchTab({url:'/pages/home/index'});}
});

