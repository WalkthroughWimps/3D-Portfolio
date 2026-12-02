/* After Effects ExtendScript entry point. Reads the exporter JSON and renders
   an isolated, transparent 30 fps composition for the Music page prototype. */
(function () {
  var scriptFile = new File($.fileName);
  var root = scriptFile.parent.parent;
  var dataFile = new File(root.fsName + "/_5-music/after-effects-prototype/baby-note-symbols.json");
  var outDir = new Folder(root.fsName + "/_5-music/after-effects-prototype/output");
  var statusFile = new File(outDir.fsName + "/render-status.json");
  outDir.create();
  function writeStatus(value) { statusFile.open("w"); statusFile.write(value); statusFile.close(); }
  function fail(error) { writeStatus('{"state":"error","message":' + JSON.stringify(String(error)) + '}'); }
  try {
    if (!dataFile.exists) throw new Error("Missing exporter JSON: " + dataFile.fsName);
    dataFile.open("r"); var data = JSON.parse(dataFile.read()); dataFile.close();
    if (!app.project) app.newProject();
    if (app.project.items.length) throw new Error("Open an empty After Effects project before running this prototype; the script will not replace existing project work.");
    var comp;
    var w = data.geometry.width, h = data.geometry.height, fps = data.excerpt.frameRate;
    var duration = data.excerpt.durationSec, origin = data.excerpt.mediaOriginVisualSec;
    comp = app.project.items.addComp("BABY_FX_MASTER", w, h, 1, duration, fps);
    comp.bgColor = [0, 0, 0];
    function addProperty(group, name) { var p=group.addProperty(name); if(!p) throw new Error("AE property unavailable: "+name); return p; }
    function addRect(group, widthExpression, heightExpression, fill, stroke) {
      var rectGroup=addProperty(group,"ADBE Vector Group"), contents=rectGroup.property("ADBE Vectors Group");
      var rect=addProperty(contents,"ADBE Vector Shape - Rect");
      rect.property("ADBE Vector Rect Size").expression="["+widthExpression+","+heightExpression+"]";
      rect.property("ADBE Vector Rect Position").setValue([0,0]);
      rect.property("ADBE Vector Rect Roundness").setValue(0);
      var f=addProperty(contents,"ADBE Vector Graphic - Fill");f.property("ADBE Vector Fill Color").setValue(fill);f.property("ADBE Vector Fill Opacity").setValue(18);
      var s=addProperty(contents,"ADBE Vector Graphic - Stroke");s.property("ADBE Vector Stroke Color").setValue(stroke);s.property("ADBE Vector Stroke Width").setValue(1);s.property("ADBE Vector Stroke Opacity").setValue(42);
      return rectGroup;
    }
    var made=0;
    data.notes.forEach(function(note){
      var noteStart=note.startSec, noteEnd=note.endSec, noteHeight=Math.max(2,note.durationSec*h), noteWidth=note.width;
      var color=note.color==="#860b07"?[0.52,0.04,0.03]:[0.09,1,0.11];
      var layer=comp.layers.addShape();layer.name="NOTE_"+note.id;layer.inPoint=Math.max(0,note.entrySec-origin);layer.outPoint=Math.min(duration,note.exitSec-origin);
      var rootVectors=layer.property("ADBE Root Vectors Group");
      var rectGroup=addRect(rootVectors,String(noteWidth),String(noteHeight),color,color);
      var rectTransform=rectGroup.property("ADBE Vector Transform Group");
      var sizeExpr="var t=time+"+origin+";var on="+noteStart+";var off="+noteEnd+";var H="+h+";var d=Math.max(0,off-on);var hh=t<on?Math.max(2,d*H):Math.max(2,(off-t)*H);["+noteWidth+",hh]";
      rectGroup.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect").property("ADBE Vector Rect Size").expression=sizeExpr;
      rectGroup.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect").property("ADBE Vector Rect Roundness").expression="var t=time+"+origin+";var on="+noteStart+";var off="+noteEnd+";var H="+h+";var d=Math.max(0,off-on);var hh=t<on?Math.max(2,d*H):Math.max(2,(off-t)*H);Math.min(10,hh*.45)";
      rectTransform.property("ADBE Vector Position").expression="var t=time+"+origin+";var on="+noteStart+";var off="+noteEnd+";var H="+h+";var d=Math.max(0,off-on);var hh=t<on?Math.max(2,d*H):Math.max(2,(off-t)*H);var head=t<on?H*Math.max(0,Math.min(1,(t-(on-1)))):H;["+(note.x+noteWidth/2)+",head-hh/2]";
      layer.property("ADBE Transform Group").property("ADBE Position").setValue([0,0]);
      var spacing=42, count=Math.max(1,Math.floor(noteHeight/spacing));
      for(var i=0;i<count;i++){
        var offset=Math.min(noteHeight-14,Math.max(14,24+i*spacing));
        var group=addProperty(rootVectors,"ADBE Vector Group");group.name="MUSICAL_SYMBOL_"+(i+1);
        var contents=group.property("ADBE Vectors Group");
        var head=addProperty(contents,"ADBE Vector Shape - Ellipse");
        var symbolSize=Math.max(4,Math.min(12,noteWidth*.46));head.property("ADBE Vector Ellipse Size").setValue([symbolSize,symbolSize*.72]);
        var fill=addProperty(contents,"ADBE Vector Graphic - Fill");fill.property("ADBE Vector Fill Color").setValue([1,.97,.72]);fill.property("ADBE Vector Fill Opacity").setValue(100);
        var stem=addProperty(contents,"ADBE Vector Shape - Rect");stem.property("ADBE Vector Rect Size").setValue([Math.max(1,symbolSize*.16),symbolSize*2.1]);stem.property("ADBE Vector Rect Position").setValue([symbolSize*.42,-symbolSize*.82]);
        var stemFill=addProperty(contents,"ADBE Vector Graphic - Fill");stemFill.property("ADBE Vector Fill Color").setValue([1,.97,.72]);
        var transform=group.property("ADBE Vector Transform Group");
        var xOffset=(i%2?1:-1)*Math.min(noteWidth*.12,1.4);
        transform.property("ADBE Vector Position").expression="var t=time+"+origin+";var on="+noteStart+";var off="+noteEnd+";var H="+h+";var d=Math.max(0,off-on);var hh=t<on?Math.max(2,d*H):Math.max(2,(off-t)*H);var head=t<on?H*Math.max(0,Math.min(1,(t-(on-1)))):H;var top=head-hh;var y=top+"+offset+";["+(note.x+noteWidth/2+xOffset)+",y-thisLayer.transform.position[1]]";
        transform.property("ADBE Vector Group Opacity").expression="var t=time+"+origin+";var on="+noteStart+";var off="+noteEnd+";var H="+h+";var d=Math.max(0,off-on);var hh=t<on?Math.max(2,d*H):Math.max(2,(off-t)*H);var head=t<on?H*Math.max(0,Math.min(1,(t-(on-1)))):H;var top=head-hh;var y=top+"+offset+";var visible=(t>=on-1 && t<off && y>=top+6 && y<H-5);visible?(56+34*Math.abs(Math.sin((t+"+(i*.31)+")*3.8))):0";
      }
      made++;
    });
    var projectFile=new File(outDir.fsName+"/baby-note-symbols.aep");app.project.save(projectFile);
    var rq=app.project.renderQueue.items.add(comp);var om=rq.outputModule(1);
    try { om.applyTemplate("Lossless with Alpha"); } catch(e) { om.applyTemplate("Lossless"); }
    om.file=new File(outDir.fsName+"/baby-note-symbols.mov");
    app.project.save(projectFile);
    rq.render=true;
    writeStatus(JSON.stringify({state:"rendered",project:projectFile.fsName,render:om.file.fsName,noteLayers:made,composition:{name:comp.name,width:w,height:h,fps:fps,duration:duration,originVisualSec:origin}}));
  } catch (error) { try { dataFile.close(); } catch(ignore){} fail(error); }
}());
