export class AssetLoader {
  private cache = new Map<string, HTMLImageElement>()

  async load(src: string): Promise<HTMLImageElement> {
    if (this.cache.has(src)) return this.cache.get(src)!
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => { this.cache.set(src, img); resolve(img) }
      img.onerror = () => reject(new Error(`Failed to load asset: ${src}`))
      img.src = src
    })
  }

  async loadAll(srcs: string[]): Promise<void> {
    await Promise.all(srcs.map(s => this.load(s)))
  }

  get(src: string): HTMLImageElement | undefined {
    return this.cache.get(src)
  }
}
