const {posterCopy} = require('./copy');
const screenshotCover = require('./screenshot-covers');

Component({
  properties: {
    product: {type: Object, value: null},
    size: {type: Number, value: 220}
  },
  data: {copy: posterCopy(), failedImage: ''},
  observers: {
    product(product) {
      const copy = posterCopy(product || {});
      this.setData({copy, screenshot: screenshotCover(product, copy.shop), failedImage: ''});
    }
  },
  methods: {
    imageFailed(event) {
      const url = event.currentTarget.dataset.url;
      if (url === this.data.product?.imageUrl) this.setData({failedImage: url});
    }
  }
});
