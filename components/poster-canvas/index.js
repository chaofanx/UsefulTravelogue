Component({
  properties: {
    width: { type: Number, value: 500 },
    height: { type: Number, value: 400 }
  },

  methods: {
    render({ wxml, style }) {
      const widget = this.selectComponent('#w2c');
      if (!widget) {
        return Promise.reject(new Error('海报画布未就绪'));
      }
      return widget.renderToCanvas({ wxml, style }).then(() => {
        return widget.canvasToTempFilePath();
      }).then(res => res.tempFilePath);
    }
  }
});
