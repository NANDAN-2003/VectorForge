import { useState,useRef } from 'react'
import reactLogo from './assets/react.svg'
import viteLogo from '/vite.svg'
import './App.css'
import Icon from './icon'
import Toolbar from './toolbar'
import Canvas from './Canvas'


function App() {
  const [currentTool, setCurrentTool] = useState(null);
  const [fillColor, setFillColor] = useState('#00bfff');
  const [strokeColor, setStrokeColor] = useState('#000000');
  const [strokeWidth, setStrokeWidth] = useState(2);

  const svgRef = useRef(null);

  

  return (  
    <>
      <div className='main' >
        <Toolbar currentTool={currentTool} 
                 setCurrentTool={setCurrentTool}
                 fillColor={fillColor}
                 setFillColor={setFillColor}
                 strokeColor={strokeColor}
                 setStrokeColor={setStrokeColor}
                 strokeWidth={strokeWidth}
                 setStrokeWidth={setStrokeWidth}
                 svgRef={svgRef}

        />
        <Canvas currentTool={currentTool}
                fillColor={fillColor}
                strokeColor={strokeColor}
                strokeWidth={strokeWidth}
                svgRef={svgRef}

        />

      </div>
    </>
  )
}

export default App
