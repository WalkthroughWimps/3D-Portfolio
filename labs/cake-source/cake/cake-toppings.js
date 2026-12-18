/* Shared frontal knife-cut views for the scene, tiers, and order thumbnails. */
(function(scope){
  const visuals = {
    strawberry: { image:'toppers/strawberry-half-v1.webp', sliceImage:'toppers/sliced-strawberry-v1.webp', heightScale:1, width:40, cutFace:true, sliceSeat:.15 },
    rosette: { image:'toppers/sliced-rosette-v1.webp', sliceImage:'toppers/piped-cut-swirl-v1.webp', heightScale:1, width:52, icing:true, sliceScale:.86 },
    pipedDollop: { image:'phase10-piped-dollop-v1.png', sliceImage:'toppers/piped-cut-dome-v1.webp', heightScale:1, width:52, icing:true, sliceScale:.78 },
    pipedRuffle: { image:'phase10-piped-ruffle-v1.png', sliceImage:'toppers/piped-ruffle-cutface-v1.webp', heightScale:1, width:52, icing:true, sliceScale:.73 },
    fondantDisc: { image:'phase10-fondant-disc-v1.png', sliceImage:'toppers/fondant-disc-cutface-v1.webp', heightScale:1, width:64, sliceSeat:.075, sliceScale:.88, homeHidden:true },
    chocolateTruffle: { image:'toppers/dark-chocolate-truffle-cut-v1.webp', heightScale:1, width:62, cutFace:true, sliceSeat:.095, sliceScale:.62, label:'Dark chocolate truffle' },
    fondantRibbon: { image:'phase10-fondant-ribbon-v1.png', sliceImage:'toppers/fondant-ribbon-cutface-v2.webp', heightScale:1, width:64, sliceSeat:.045, sliceScale:.57 },
    chocolateChips: { image:'toppers/chocolate-chip-cutface-v1.webp', heightScale:1, width:34, cutFace:true, sliceSeat:.05, sliceScale:.16, sliceSpread:true },
    cookieCrumble: { image:'toppers/cookie-crumble-cutface-v1.webp', heightScale:1, width:34, cutFace:true, sliceSeat:.05, sliceScale:.16, sliceSpread:true, label:'Cookies & cream crumble' },
    candyCoatedChocolate: { image:'toppers/candy-coated-cutface-v1.webp', heightScale:1, width:30, cutFace:true, sliceSeat:.052, sliceScale:.145, sliceSpread:true },
    almondPieces: { image:'toppers/almond-cutface-v1.webp', heightScale:1, width:42, cutFace:true, sliceSeat:.05, sliceScale:.15, clusterRank:1 },
    walnutPieces: { image:'toppers/walnut-cutface-v1.webp', sliceImage:'toppers/walnut-edge-cut-v1.webp', heightScale:1, width:42, cutFace:true, sliceSeat:.089, sliceScale:.23, clusterRank:3 },
    caramelNutChocolate: { image:'toppers/caramel-nut-chocolate-cutface-v1.webp', heightScale:1, width:44, cutFace:true, sliceSeat:.12, sliceScale:.69 },
    peanutButterCup: { image:'toppers/peanut-butter-cup-cutface-v1.webp', heightScale:1, width:44, cutFace:true, sliceSeat:.10, sliceScale:.58 },
    blueberries: { image:'toppers/blueberries-cutface-v1.webp', sliceImage:'toppers/blueberry-single-cut-v1.webp', heightScale:1, width:74, cutFace:true, sliceSeat:.055, sliceScale:.23, clusterRank:2, label:'Blueberries' },
    raspberries: { image:'toppers/raspberries-cutface-v1.webp', sliceImage:'toppers/raspberry-single-cut-v1.webp', heightScale:1, width:70, cutFace:true, sliceSeat:.06, sliceScale:.31, clusterRank:4, label:'Raspberries' },
    chocolateCurls: { image:'toppers/chocolate-curls-cutface-v1.webp', heightScale:1, width:80, cutFace:true, sliceSeat:.04, sliceScale:.67, label:'Chocolate curls' },
    rainbowSprinkles: { image:'toppers/rainbow-sprinkles-cutface-v1.webp', sliceImage:'toppers/rainbow-sprinkles-resting-v1.webp', heightScale:1, width:86, cutFace:true, sliceSeat:.031, sliceScale:.15, sliceSpread:true, label:'Rainbow sprinkles' }
  };
  Object.values(visuals).forEach(v=>{if(v.sprites)Object.freeze(v.sprites);Object.freeze(v);});
  Object.freeze(visuals);
  if(typeof module!=='undefined')module.exports=visuals;else scope.CakeToppingVisuals=visuals;
})(typeof window==='undefined'?globalThis:window);
