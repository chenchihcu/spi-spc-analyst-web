/* render/overview.mjs */
import { S } from "../core/core.mjs";

function chartName(chart=S.chart){return{xbars:"X̄-S",xbarr:"X̄-R",imr:"I-MR",p:"P′ 圖",u:"U′ 圖",g:"G 圖",ewma:"EWMA",cusum:"CUSUM"}[chart]||"管制圖"}
export { chartName };
