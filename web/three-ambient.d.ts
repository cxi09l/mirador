declare module "three" {
  export class Color {
    constructor(color?: number | string);
    set(color: number | string): this;
  }

  export class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
    copy(v: Vector3): this;
    sub(v: Vector3): this;
    max(v: Vector3): this;
    length(): number;
  }

  export class Box3 {
    min: Vector3;
    max: Vector3;
    setFromObject(object: Object3D): this;
    isEmpty(): boolean;
    getCenter(target: Vector3): Vector3;
    getSize(target: Vector3): Vector3;
  }

  export interface BufferAttributeLike {
    count: number;
  }

  export class BufferGeometry {
    attributes: Record<string, BufferAttributeLike | undefined>;
    index: BufferAttributeLike | null;
    computeVertexNormals(): void;
    computeBoundingBox(): void;
    dispose(): void;
  }

  export class Texture {
    dispose(): void;
  }

  export class Material {
    wireframe?: boolean;
    vertexColors?: boolean;
    metalness?: number;
    map?: Texture | null;
    normalMap?: Texture | null;
    roughnessMap?: Texture | null;
    metalnessMap?: Texture | null;
    emissiveMap?: Texture | null;
    aoMap?: Texture | null;
    envMap?: Texture | null;
    dispose(): void;
  }

  export interface MeshStandardMaterialParameters {
    color?: number | string;
    roughness?: number;
    metalness?: number;
    vertexColors?: boolean;
    wireframe?: boolean;
  }

  export class MeshStandardMaterial extends Material {
    constructor(parameters?: MeshStandardMaterialParameters);
  }

  export class Object3D {
    position: Vector3;
    rotation: { x: number; y: number; z: number };
    traverse(callback: (object: Object3D) => void): void;
  }

  export class Group extends Object3D {
    add(...objects: Object3D[]): this;
  }

  export class Mesh extends Object3D {
    isMesh: true;
    geometry: BufferGeometry;
    material: Material | Material[];
    constructor(geometry: BufferGeometry, material?: Material | Material[]);
  }

  export class Scene extends Object3D {
    background: Color | null;
    add(...objects: Object3D[]): this;
    remove(...objects: Object3D[]): this;
  }

  export class PerspectiveCamera extends Object3D {
    fov: number;
    aspect: number;
    near: number;
    far: number;
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    lookAt(x: number, y: number, z: number): void;
    updateProjectionMatrix(): void;
  }

  export class HemisphereLight extends Object3D {
    constructor(skyColor?: number | string, groundColor?: number | string, intensity?: number);
  }

  export class DirectionalLight extends Object3D {
    constructor(color?: number | string, intensity?: number);
  }

  export interface WebGLRendererParameters {
    canvas?: HTMLCanvasElement;
    antialias?: boolean;
    alpha?: boolean;
    powerPreference?: string;
  }

  export class WebGLRenderer {
    domElement: HTMLCanvasElement;
    outputColorSpace: string;
    constructor(parameters?: WebGLRendererParameters);
    setPixelRatio(value: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    render(scene: Scene, camera: PerspectiveCamera): void;
    forceContextLoss(): void;
    dispose(): void;
  }

  export const SRGBColorSpace: string;
}

declare module "three/examples/jsm/controls/OrbitControls.js" {
  import type { Object3D, Vector3 } from "three";

  export class OrbitControls {
    target: Vector3;
    enableDamping: boolean;
    dampingFactor: number;
    autoRotate: boolean;
    autoRotateSpeed: number;
    minDistance: number;
    maxDistance: number;
    constructor(camera: Object3D, domElement?: HTMLElement | null);
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
    update(): boolean;
    dispose(): void;
  }
}

declare module "three/examples/jsm/loaders/GLTFLoader.js" {
  import type { Group } from "three";

  export interface GLTF {
    scene: Group;
    parser?: {
      json?: {
        materials?: unknown[];
      };
    };
  }

  export class GLTFLoader {
    loadAsync(url: string): Promise<GLTF>;
  }
}

declare module "three/examples/jsm/loaders/OBJLoader.js" {
  import type { Group } from "three";

  export class OBJLoader {
    loadAsync(url: string): Promise<Group>;
  }
}

declare module "three/examples/jsm/loaders/PLYLoader.js" {
  import type { BufferGeometry } from "three";

  export class PLYLoader {
    loadAsync(url: string): Promise<BufferGeometry>;
  }
}

declare module "three/examples/jsm/loaders/STLLoader.js" {
  import type { BufferGeometry } from "three";

  export class STLLoader {
    loadAsync(url: string): Promise<BufferGeometry>;
  }
}
