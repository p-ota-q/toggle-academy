// トップページの設定。ページの中に、そのまま置く
import { calmSwitch, speedChoice } from './settings.ts'

document.querySelector('#settings')?.append(calmSwitch(), speedChoice())
