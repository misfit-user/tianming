// 书房的模型与光照贴图怎么取：桌面端（file://）由 three 自己读；网页版与安卓（https）先用健壮加载取回字节，再交加载器就地解开。
// 取回来的不能绕 blob: 地址再读一遍：页面的内容策略不许 fetch blob:（index.html 的 connect-src），绕了就读不着
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { isRemoteUrl, fetchWithRetry } from '../../core/net.js';

const direct = (url) => !isRemoteUrl(url) || typeof fetch !== 'function';
const bytes = (url) => fetchWithRetry(url, { attempts: 3, stallMs: 30000, responseType: 'arrayBuffer' });

// basePath：模型里提到的旁的文件从哪里找
export async function loadGltf(url, basePath) {
  const loader = new GLTFLoader();
  return direct(url) ? loader.loadAsync(url) : loader.parseAsync(await bytes(url), basePath);
}

export async function loadHdr(url) {
  const loader = new RGBELoader();
  if (direct(url)) return loader.loadAsync(url);
  const { data, width, height, type } = loader.parse(await bytes(url));
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type);
  tex.colorSpace = THREE.LinearSRGBColorSpace;      // 以下几样与 RGBELoader 自己读时给的一致
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}
