export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('Preload');
  }

  create() {
    const label = this.add
      .text(0, 0, 'Nova Catchers', { fontFamily: 'sans-serif', fontSize: '40px', color: '#9ff5ff' })
      .setOrigin(0.5);
    const place = (size) => label.setPosition(size.width / 2, size.height / 2);
    place(this.scale);
    this.scale.on('resize', place);
  }
}
