// node tools/sweep.mjs : 掃引検査（中身は tools/sweep-core.mjs。verify.mjs もブラウザの中で同じものを回す）
import { Body, N, NODES } from '../js/body.js'
import * as THREE from 'three'
import { sweep } from './sweep-core.mjs'
const r = sweep({ Body, N, NODES, V: THREE.Vector3 }); for (const o of r.out) console.log(JSON.stringify(o)); const { out, ...s } = r; console.log(JSON.stringify(s))
