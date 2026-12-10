import React from 'react'

import './toolbar.css'

function Icon({imageSrc ,alt='icon',className='icon-image',shapeType='icon-type',setCurrentTool,currentTool}) {
  const handleDragStart=(e)=>{
    if (shapeType !== 'pencil') {
      e.dataTransfer.setData('shapeType', shapeType);
    }
  };
  const handleClick = () => {
    setCurrentTool(shapeType);
  };
  const isActive = currentTool === shapeType;

  return (
    
    <div 
      className={`icon ${isActive ? 'active-tool' : ''}`}
      draggable={shapeType !== 'pencil'}
      onDragStart={handleDragStart}
      onClick={handleClick}
    >
        <img src={imageSrc} alt={alt} className={className} height={100} width={100}/>
      
    </div>
   
    
  );
}


export default Icon;
