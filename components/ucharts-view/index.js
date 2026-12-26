const uCharts = require('@qiun/ucharts');

const DEFAULT_COLORS = ['#4A90D9', '#FF6B6B', '#38C172', '#FFD93D', '#6C5CE7', '#FF8C42', '#00BCD4', '#999999'];

function isDarkMode() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : {};
    return info.theme === 'dark';
  } catch (e) {
    return false;
  }
}

Component({
  properties: {
    type: { type: String, value: 'ring' }, // ring | column | line
    data: { type: Array, value: [] },
    categories: { type: Array, value: [] },
    series: { type: Array, value: [] },
    width: { type: Number, value: 360 }, // rpx
    height: { type: Number, value: 360 }, // rpx
    ringWidth: { type: Number, value: 24 },
    colors: { type: Array, value: [] },
    centerText: { type: String, value: '' },
    centerSub: { type: String, value: '' },
    opts: { type: Object, value: {} }
  },

  data: {
    _ready: false
  },

  observers: {
    'data, series, categories, type'() {
      if (this.data._ready) {
        this.renderChart();
      }
    }
  },

  lifetimes: {
    ready() {
      this.data._ready = true;
      this.renderChart();
    },
    detached() {
      this._chart = null;
    }
  },

  methods: {
    renderChart() {
      const { type, data, categories, series } = this.data;
      if (type === 'ring' && (!data || data.length === 0)) {
        this._chart = null;
        return;
      }
      if ((type === 'column' || type === 'line') && (!series || series.length === 0)) {
        this._chart = null;
        return;
      }

      const query = this.createSelectorQuery();
      query.select('#uchart-canvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node || !res[0].width || !res[0].height) {
            return;
          }
          const canvas = res[0].node;
          const ctx = canvas.getContext('2d');
          const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2;
          const w = res[0].width;
          const h = res[0].height;

          canvas.width = w * dpr;
          canvas.height = h * dpr;
          ctx.scale(dpr, dpr);

          const dark = isDarkMode();
          const colors = this.data.colors.length > 0 ? this.data.colors : DEFAULT_COLORS;
          const baseOpts = {
            type,
            context: ctx,
            canvasId: 'uchart-canvas',
            canvas2d: true,
            width: w,
            height: h,
            pixelRatio: dpr,
            padding: type === 'ring' ? [8, 8, 8, 8] : [16, 12, 8, 8],
            background: dark ? '#242424' : '#FFFFFF',
            color: colors,
            animation: true,
            legend: { show: false },
            dataLabel: false,
            fontColor: dark ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.65)',
            fontSize: 11
          };

          if (type === 'ring') {
            const chartSeries = [
              {
                data: data.map((item, idx) => ({
                  name: item.name,
                  value: Number(item.value) || 0,
                  color: item.iconColor || item.color || colors[idx % colors.length]
                }))
              }
            ];
            this._chart = new uCharts({
              ...baseOpts,
              series: chartSeries,
              title: { name: '' },
              subtitle: { name: '' },
              extra: {
                ring: {
                  ringWidth: this.data.ringWidth,
                  activeOpacity: 0.6,
                  activeRadius: 8,
                  offsetAngle: -90,
                  border: true,
                  borderWidth: 3,
                  borderColor: dark ? '#242424' : '#FFFFFF'
                }
              },
              ...(this.data.opts || {})
            });
          } else {
            this._chart = new uCharts({
              ...baseOpts,
              categories: categories || [],
              series: series || [],
              xAxis: {
                disableGrid: true,
                fontColor: dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)'
              },
              yAxis: {
                gridType: 'dash',
                gridColor: dark ? '#383838' : '#EEEEEE',
                data: [{ fontColor: dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)' }]
              },
              extra: type === 'column'
                ? { column: { type: 'group', width: 18, borderRadius: 4 } }
                : { line: { type: 'curve', width: 2 } },
              ...(this.data.opts || {})
            });
          }
        });
    },

    onTap(e) {
      if (!this._chart) return;
      const index = typeof this._chart.getCurrentDataIndex === 'function'
        ? this._chart.getCurrentDataIndex(e)
        : -1;
      if (this.data.type === 'ring' && index >= 0 && this.data.data[index]) {
        this.triggerEvent('itemtap', { index, item: this.data.data[index] });
      } else if (typeof this._chart.showToolTip === 'function') {
        this._chart.showToolTip(e);
        this.triggerEvent('itemtap', { index });
      }
    }
  }
});
