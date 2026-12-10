import React from 'react';
import Icon from './icon';
import circleImage from './images/circle.svg';
import rectangleImage from './images/rectangle.svg';
import squareImage from './images/square.svg';
import triangleImage from './images/triangle.svg';
import pencilImage from './images/pencil.svg';
import eraserImage from './images/eraser.svg';

export default function Toolbar({
  currentTool,
  setCurrentTool,
  fillColor,
  setFillColor,
  strokeColor,
  setStrokeColor,
  strokeWidth,
  setStrokeWidth,
}) {
  // Download handler
  const handleDownloadSVG = () => {
    const svgElement = document.getElementById('svg-canvas');
    if (!svgElement) {
      alert("SVG canvas not found!");
      return;
    }

    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgElement);

    if (!source.match(/^<\?xml/)) {
      source = '<?xml version="1.0" standalone="no"?>\r\n' + source;
    }

    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'my-canvas.svg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className='toolbar'>
      <div className='icons-section'>
        <Icon imageSrc={circleImage} alt='circle' className='circle-Image' shapeType="circle" setCurrentTool={setCurrentTool} currentTool={currentTool} />
        <Icon imageSrc={rectangleImage} alt='rectangle' className='rectangle-Image' shapeType="rectangle" setCurrentTool={setCurrentTool} currentTool={currentTool} />
        <Icon imageSrc={squareImage} alt='square' className='square-Image' shapeType="square" setCurrentTool={setCurrentTool} currentTool={currentTool} />
        <Icon imageSrc={triangleImage} alt='triangle' className='triangle-Image' shapeType="triangle" setCurrentTool={setCurrentTool} currentTool={currentTool} />
        <Icon imageSrc={pencilImage} alt='pencil' className='pencil-image' shapeType="pencil" setCurrentTool={setCurrentTool} currentTool={currentTool} />
        <Icon imageSrc={eraserImage} alt='eraser' className='eraser-image' shapeType="eraser" setCurrentTool={setCurrentTool} currentTool={currentTool} />
      </div>

      <div className='settings-section'>
        <label>
          Fill Color:
          <input
            type="color"
            value={fillColor}
            onChange={(e) => setFillColor(e.target.value)}
          />
        </label>

        <label>
          Stroke Color:
          <input
            type="color"
            value={strokeColor}
            onChange={(e) => setStrokeColor(e.target.value)}
          />
        </label>

        <label>
          Stroke Width:
          <input
            type="number"
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            min={1}
            max={10}
          />
        </label>
      </div>

      <div className='download-section'>
        <button onClick={handleDownloadSVG}>Download SVG</button>
      </div>
    </div>
  );
}
