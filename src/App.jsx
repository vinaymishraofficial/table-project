import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Table, Plus, Minus, Merge, Columns, Rows, Code, Palette, TextSelect, Scissors, RotateCcw, RotateCw, EyeOff, FileText, Ruler, TrendingUp, Grid } from 'lucide-react';

// --- CUSTOM HOOK: useUndoableState ---

/**
 * This hook provides 'Undo' and 'Redo' functionality for any state.
 * यह हुक किसी भी state के लिए 'Undo' और 'Redo' कार्यक्षमता प्रदान करता है।
 */
const useUndoableState = (initialState) => {
  const [state, setState] = useState(initialState);
  
  const historyRef = useRef([initialState]);
  const indexRef = useRef(0);
  
  const setUndoableState = useCallback((newState) => {
    const nextState = typeof newState === 'function' ? newState(state) : newState;

    if (nextState === state) return;

    // Save only if the new state is structurally different
    if (JSON.stringify(historyRef.current[indexRef.current]) !== JSON.stringify(nextState)) {
      historyRef.current = historyRef.current.slice(0, indexRef.current + 1);
      historyRef.current.push(nextState);
      indexRef.current = historyRef.current.length - 1;
    }
    
    setState(nextState);
  }, [state]);
  
  // A specific function to force a history commit for resizing operations
  const commitHistory = useCallback((currentState) => {
    const currentSerialized = JSON.stringify(historyRef.current[indexRef.current]);
    const stateSerialized = JSON.stringify(currentState);
    
    // Only commit if the state at the top of history is NOT the current state
    if (currentSerialized !== stateSerialized) {
      historyRef.current = historyRef.current.slice(0, indexRef.current + 1);
      historyRef.current.push(currentState);
      indexRef.current = historyRef.current.length - 1;
    }
  }, []);

  const undo = useCallback(() => {
    if (indexRef.current > 0) {
      indexRef.current -= 1;
      const previousState = historyRef.current[indexRef.current];
      setState(previousState);
    }
  }, []);

  const redo = useCallback(() => {
    if (indexRef.current < historyRef.current.length - 1) {
      indexRef.current += 1;
      const nextState = historyRef.current[indexRef.current];
      setState(nextState);
    }
  }, []);

  const canUndo = indexRef.current > 0;
  const canRedo = indexRef.current < historyRef.current.length - 1;

  return [state, setUndoableState, undo, canUndo, redo, canRedo, commitHistory];
};


// --- INITIAL STATE & UTILITIES ---

const initialCell = {
  content: 'Cell', // Content
  isHeader: false,
  rowSpan: 1,
  colSpan: 1,
  hidden: false,
  style: {
    textAlign: 'center',
    backgroundColor: '#ffffff',
    color: '#333333',
    padding: '12px 16px', // Default padding
    fontSize: '14px',
    visibility: 'visible',
  }
};

const createInitialGrid = (rows, cols) => {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ...initialCell }))
  );
};

// Global styles now include user-friendly spacing controls
const getDefaultBorderStyles = (color = '#000000', width = '1px', style = 'solid') => ({
  border: `${width} ${style} ${color}`,
  borderCollapse: 'collapse',
  tableAlignment: 'center', 
  verticalMarginPx: 16,
  tablePaddingPx: 0,
});

// Initial structure state includes grid, row heights, and column widths
const initialStructureState = {
    grid: createInitialGrid(4, 4),
    rowMinimumHeights: Array(4).fill(40), // Default min height 40px
    columnWidths: Array(4).fill(100), // Default width 100px
};

const App = () => {
  // Use useUndoableState to manage grid structure, heights, and widths together
  const [structure, setStructure, undo, canUndo, redo, canRedo, commitHistory] = useUndoableState(initialStructureState);
  
  // Destructure for easy access
  const grid = structure.grid;
  const rowMinimumHeights = structure.rowMinimumHeights;
  const columnWidths = structure.columnWidths; // New: Column widths
  
  const [htmlOutput, setHtmlOutput] = useState('');
  const [selectedCells, setSelectedCells] = useState([]); 
  const [globalStyles, setGlobalStyles] = useState(getDefaultBorderStyles());
  const [message, setMessage] = useState('');
  const [activeTab, setActiveTab] = useState('design');
  const [pageConstraint, setPageConstraint] = useState('none');

  // --- Resizing State (For Dragging) ---
  const [isResizingRow, setIsResizingRow] = useState(null); // null or row index
  const [isResizingCol, setIsResizingCol] = useState(null); // null or col index
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [initialValue, setInitialValue] = useState(0); 

  // --- Mouse drag selection state ---
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState(null);

  // --- Local state to maintain cursor focus ---
  const [editingCellContent, setEditingCellContent] = useState('');

  const totalRows = useMemo(() => grid.length, [grid]);
  const totalCols = useMemo(() => (grid.length > 0 ? grid[0].length : 0), [grid]);
  
  // SelectedCell will only return a cell if EXACTLY one is selected, allowing content editing.
  const selectedCell = useMemo(() => {
      if (selectedCells.length === 1) {
          const { r, c } = selectedCells[0];
          const cell = grid[r][c];
          if (!cell.hidden) return cell;
      }
      return null;
  }, [selectedCells, grid]);

  // Sync local editing state whenever the selected cell changes.
  useEffect(() => {
      if (selectedCell) {
          setEditingCellContent(selectedCell.content);
      } else {
          setEditingCellContent('');
      }
  }, [selectedCell]);


  // --- UI ACTIONS ---

  const showMessage = (msg, duration = 3000) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), duration);
  };

  const handleCellClick = (r, c, ctrlKey = false) => {
    handleContentCommit(); 

    setSelectedCells(prev => {
      const currentCell = grid[r][c];

      if (currentCell.hidden) {
        showMessage("Cannot select hidden cell. Select the top-left merged cell instead.");
        return prev;
      }
      
      const isSelected = prev.some(cell => cell.r === r && cell.c === c);
      
      let newSelection;
      
      // If Ctrl/Cmd key is pressed, add to selection
      if (ctrlKey) {
        if (isSelected) {
          newSelection = prev.filter(cell => cell.r !== r || cell.c !== c);
        } else {
          newSelection = [...prev, { r, c }]; 
        }
      } else {
        // Single click without Ctrl replaces selection
        newSelection = [{ r, c }];
      }

      const validSelection = newSelection.filter(cell => !grid[cell.r][cell.c].hidden);
      return validSelection;
    });
  };

  const handleCellMouseDown = (r, c, e) => {
    if (e.ctrlKey || e.metaKey) {
      // Let handleCellClick handle Ctrl+Click
      handleCellClick(r, c, true);
      return;
    }
    
    handleContentCommit();
    const currentCell = grid[r][c];
    
    if (currentCell.hidden) {
      showMessage("Cannot select hidden cell. Select the top-left merged cell instead.");
      return;
    }

    setIsDragging(true);
    setDragStart({ r, c });
    setSelectedCells([{ r, c }]);
  };

  const handleCellMouseEnter = (r, c) => {
    if (!isDragging || !dragStart) return;

    const currentCell = grid[r][c];
    if (currentCell.hidden) return;

    const minR = Math.min(dragStart.r, r);
    const maxR = Math.max(dragStart.r, r);
    const minC = Math.min(dragStart.c, c);
    const maxC = Math.max(dragStart.c, c);

    const newSelection = [];
    for (let row = minR; row <= maxR; row++) {
      for (let col = minC; col <= maxC; col++) {
        if (!grid[row][col].hidden) {
          newSelection.push({ r: row, c: col });
        }
      }
    }

    setSelectedCells(newSelection);
  };

  const handleCellMouseUp = () => {
    setIsDragging(false);
    setDragStart(null);
  };

  const clearSelection = () => {
      handleContentCommit();
      setSelectedCells([]);
  };

  // --- GRID MANIPULATION ---
  const addRow = useCallback((index) => {
    handleContentCommit();
    const newRow = Array.from({ length: totalCols }, () => ({ ...initialCell }));
    
    setStructure(prev => {
        const newGrid = [
            ...prev.grid.slice(0, index),
            newRow,
            ...prev.grid.slice(index)
        ];
        const newHeights = [...prev.rowMinimumHeights];
        newHeights.splice(index, 0, 40); 
        
        return { grid: newGrid, rowMinimumHeights: newHeights, columnWidths: prev.columnWidths };
    });
    
    clearSelection();
    showMessage(`Row ${index + 1} Added.`); // पंक्ति ${index + 1} जोड़ी गई।
  }, [totalCols, setStructure]);

  const removeRow = useCallback((index) => {
    handleContentCommit();
    if (totalRows <= 1) {
      showMessage("The last row cannot be removed."); // अंतिम पंक्ति को हटाया नहीं जा सकता।
      return;
    }
    
    setStructure(prev => {
        const newGrid = prev.grid.filter((_, i) => i !== index);
        const newHeights = prev.rowMinimumHeights.filter((_, i) => i !== index);
        return { grid: newGrid, rowMinimumHeights: newHeights, columnWidths: prev.columnWidths };
    });

    clearSelection();
    showMessage(`Row ${index + 1} Removed.`); // पंक्ति ${index + 1} हटाई गई।
  }, [totalRows, setStructure]);

  const addColumn = useCallback((index) => {
    handleContentCommit();
    
    setStructure(prev => {
        const newGrid = prev.grid.map(row => [
            ...row.slice(0, index),
            { ...initialCell },
            ...row.slice(index)
        ]);
        const newWidths = [...prev.columnWidths];
        newWidths.splice(index, 0, 100); // Insert default 100px width
        
        return { grid: newGrid, rowMinimumHeights: prev.rowMinimumHeights, columnWidths: newWidths };
    });

    clearSelection();
    showMessage(`Column ${index + 1} Added.`); // कॉलम ${index + 1} जोड़ा गया।
  }, [setStructure]);

  const removeColumn = useCallback((index) => {
    handleContentCommit();
    if (totalCols <= 1) {
      showMessage("The last column cannot be removed."); // अंतिम कॉलम को हटाया नहीं जा सकता।
      return;
    }
    
    setStructure(prev => {
        const newGrid = prev.grid.map(row => row.filter((_, i) => i !== index));
        const newWidths = prev.columnWidths.filter((_, i) => i !== index);
        return { grid: newGrid, rowMinimumHeights: prev.rowMinimumHeights, columnWidths: newWidths };
    });

    clearSelection();
    showMessage(`Column ${index + 1} Removed.`); // कॉलम ${index + 1} हटाया गया।
  }, [totalCols, setStructure]);

  // Merge, Unmerge, ToggleHeader logic remains the same, only structure state is updated
  // ... (omitting merge/unmerge for brevity but keeping them functional) ...

  const mergeCells = useCallback(() => {
    handleContentCommit();
    if (selectedCells.length < 2) {
      showMessage("Select at least two cells to merge.");
      return;
    }

    // Helper function to check if two cells are adjacent (share an edge)
    const areAdjacent = (cell1, cell2) => {
      const rowDiff = Math.abs(cell1.r - cell2.r);
      const colDiff = Math.abs(cell1.c - cell2.c);
      // Adjacent means exactly one step away in either row or column (not diagonal)
      return (rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1);
    };

    // Check if all selected cells form a connected group (no isolated cells)
    const isConnected = () => {
      if (selectedCells.length === 1) return true;
      
      const visited = new Set();
      const queue = [selectedCells[0]];
      visited.add(`${selectedCells[0].r},${selectedCells[0].c}`);
      
      while (queue.length > 0) {
        const current = queue.shift();
        
        // Find all adjacent selected cells
        selectedCells.forEach(cell => {
          const key = `${cell.r},${cell.c}`;
          if (!visited.has(key) && areAdjacent(current, cell)) {
            visited.add(key);
            queue.push(cell);
          }
        });
      }
      
      return visited.size === selectedCells.length;
    };

    if (!isConnected()) {
      showMessage("Invalid selection: All selected cells must be connected (share edges). Diagonal or separated cells cannot be merged.");
      return;
    }

    const rows = selectedCells.map(c => c.r);
    const cols = selectedCells.map(c => c.c);
    const minR = Math.min(...rows);
    const maxR = Math.max(...rows);
    const minC = Math.min(...cols);
    const maxC = Math.max(...cols);

    const rowSpan = maxR - minR + 1;
    const colSpan = maxC - minC + 1;

    // Check if any selected cell is already merged or hidden
    for (const { r, c } of selectedCells) {
      const cell = grid[r][c];
      if (cell.hidden) {
        showMessage("Cannot merge: Selection contains already merged cells. Unmerge them first.");
        return;
      }
      if (cell.rowSpan > 1 || cell.colSpan > 1) {
        showMessage("Cannot merge: Selection contains already merged cells. Unmerge them first.");
        return;
      }
    }

    setStructure(prev => {
      let newGrid = prev.grid.map(row => row.map(cell => ({ ...cell })));

      // Store original content of all selected cells
      const mergedContent = [];
      selectedCells.forEach(({ r, c }) => {
        if (newGrid[r][c].content && newGrid[r][c].content !== 'Cell') {
          mergedContent.push(newGrid[r][c].content);
        }
      });
      
      // Use the first non-default content
      if (mergedContent.length > 0) {
        newGrid[minR][minC].content = mergedContent[0];
      }

      // Apply merge - this creates a rectangular area
      newGrid[minR][minC].rowSpan = rowSpan;
      newGrid[minR][minC].colSpan = colSpan;
      
      // Hide cells in the rectangular bounds
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          if (r !== minR || c !== minC) {
            newGrid[r][c].hidden = true;
          }
        }
      }

      return { ...prev, grid: newGrid };
    });
    clearSelection(); 
    showMessage(`Successfully merged ${selectedCells.length} connected cells (${rowSpan}×${colSpan} area)`);
  }, [selectedCells, grid, setStructure]);

  const unmergeCells = useCallback(() => {
    handleContentCommit();
    if (selectedCells.length !== 1) {
      showMessage("Select exactly one merged cell (top-left) to split/unmerge."); // स्प्लिट/अनमर्ज करने के लिए ठीक एक मर्ज की गई सेल (टॉप-लेफ्ट) का चयन करें।
      return;
    }

    const { r, c } = selectedCells[0];
    const cell = grid[r][c];

    if (cell.rowSpan <= 1 && cell.colSpan <= 1) {
      showMessage("This cell is not merged, it cannot be split."); // यह सेल मर्ज नहीं है, इसे स्प्लिट नहीं किया जा सकता।
      return;
    }

    const rowSpan = cell.rowSpan;
    const colSpan = cell.colSpan;

    setStructure(prev => {
      const newGrid = prev.grid.map(row => row.map(cell => ({ ...cell })));

      newGrid[r][c].rowSpan = 1;
      newGrid[r][c].colSpan = 1;

      // Show all hidden cells again
      for (let row = r; row < r + rowSpan; row++) {
        for (let col = c; col < c + colSpan; col++) {
          if (row < totalRows && col < totalCols) {
            if (row !== r || col !== c) {
              newGrid[row][col] = { ...initialCell, content: 'Cell' };
              newGrid[row][col].hidden = false;
              newGrid[row][col].style.visibility = 'visible'; 
            }
          }
        }
      }

      return { ...prev, grid: newGrid };
    });
    clearSelection();
    showMessage("Cell successfully split/unmerged.");
  }, [selectedCells, grid, totalRows, totalCols, setStructure]);
  
  const toggleHeader = useCallback(() => {
    handleContentCommit();
    if (selectedCells.length === 0) {
      showMessage("Select cell(s) to toggle header."); // हेडर टॉगल करने के लिए सेल का चयन करें।
      return;
    }

    setStructure(prev => {
      const newGrid = prev.grid.map(row => row.map(cell => ({ ...cell })));
      const isHeader = !newGrid[selectedCells[0].r][selectedCells[0].c].isHeader;

      selectedCells.forEach(({ r, c }) => {
        if (!newGrid[r][c].hidden) {
          newGrid[r][c].isHeader = isHeader;
        }
      });
      return { ...prev, grid: newGrid };
    });
    showMessage(`Cell set as ${!grid[selectedCells[0].r][selectedCells[0].c].isHeader ? 'Standard Data (td)' : 'Header (th)'}.`); // सेल को ${!grid[selectedCells[0].r][selectedCells[0].c].isHeader ? 'Standard Data (td)' : 'Header (th)'} के रूप में सेट किया गया।
  }, [selectedCells, grid, setStructure]);
  
  const toggleVisibility = useCallback(() => {
    handleContentCommit();
    if (selectedCells.length === 0) {
        showMessage("Select cell(s) to toggle Visibility."); // विजिबिलिटी टॉगल करने के लिए सेल का चयन करें।
        return;
    }
    
    setStructure(prev => {
        const newGrid = prev.grid.map(row => row.map(cell => ({ ...cell })));
        
        selectedCells.forEach(({ r, c }) => {
            const cell = newGrid[r][c];
            
            if (!cell.hidden) { 
                const isCurrentlyHidden = cell.style.visibility === 'hidden';
                cell.style.visibility = isCurrentlyHidden ? 'visible' : 'hidden';
            }
        });
        
        return { ...prev, grid: newGrid };
    });
    
    const firstCell = grid[selectedCells[0].r][selectedCells[0].c];
    const wasHidden = firstCell.style.visibility === 'hidden';

    showMessage(`Cell visibility set to ${wasHidden ? 'visible' : 'hidden'}.`); // सेल विजिबिलिटी को ${wasHidden ? 'visible' : 'hidden'} पर सेट किया गया।
  }, [selectedCells, grid, setStructure]);


  // --- RESIZING LOGIC (DRAG-AND-DROP) ---
  
  // 1. Start Drag
  const startRowResize = (e, index) => {
    e.preventDefault();
    setIsResizingRow(index);
    setStartPos({ x: e.clientX, y: e.clientY });
    setInitialValue(rowMinimumHeights[index]);
  };
  
  const startColResize = (e, index) => {
    e.preventDefault();
    // Index i is the divider AFTER column i.
    // Index 0 means the divider after column A.
    // Since we resize column i (which is before the divider i), we set isResizingCol to i.
    setIsResizingCol(index); 
    setStartPos({ x: e.clientX, y: e.clientY });
    setInitialValue(columnWidths[index]);
  };

  // 2. Drag Move
  const handleMouseMove = useCallback((e) => {
    // Prevent unneeded re-renders when not resizing
    if (isResizingRow === null && isResizingCol === null) return; 

    if (isResizingRow !== null) {
      const deltaY = e.clientY - startPos.y;
      const newHeight = Math.max(20, initialValue + deltaY); // Min height 20px
      
      // Directly update the state without creating history points mid-drag
      setStructure(prev => {
        const newHeights = [...prev.rowMinimumHeights];
        // isResizingRow holds the index of the row whose height is being adjusted
        newHeights[isResizingRow] = newHeight;
        // Important: Return the complete structure object
        return { ...prev, rowMinimumHeights: newHeights };
      });

    } else if (isResizingCol !== null) {
      const deltaX = e.clientX - startPos.x;
      const newWidth = Math.max(50, initialValue + deltaX); // Min width 50px
      
      setStructure(prev => {
        const newWidths = [...prev.columnWidths];
        // isResizingCol holds the index of the column whose width is being adjusted
        newWidths[isResizingCol] = newWidth;
        // Important: Return the complete structure object
        return { ...prev, columnWidths: newWidths };
      });
    }
  }, [isResizingRow, isResizingCol, startPos, initialValue, setStructure]);

  // 3. Drag End
  const handleMouseUp = useCallback(() => {
    if (isResizingRow !== null || isResizingCol !== null) {
      // Use commitHistory to add the final resized state to the undo history
      commitHistory(structure);
      setIsResizingRow(null);
      setIsResizingCol(null);
      showMessage('Resizing finished.'); // रिसाइज़िंग पूरी हुई।
    }
  }, [isResizingRow, isResizingCol, commitHistory, structure]);

  // Attach global listeners for resizing and drag selection
  useEffect(() => {
    // Only attach if actively resizing to avoid unnecessary listeners/performance hit
    if (isResizingRow !== null || isResizingCol !== null) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    } else {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    }
    
    // Add global mouseup for drag selection
    if (isDragging) {
      window.addEventListener('mouseup', handleCellMouseUp);
    } else {
      window.removeEventListener('mouseup', handleCellMouseUp);
    }
    
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('mouseup', handleCellMouseUp);
    };
  }, [isResizingRow, isResizingCol, handleMouseMove, handleMouseUp, isDragging]);


  // --- STYLING & CONTENT EDITING ---
  
  const handleContentCommit = useCallback(() => {
    if (selectedCells.length === 1 && selectedCell) {
        const { r, c } = selectedCells[0];
        
        if (editingCellContent !== selectedCell.content) {
            setStructure(prev => {
                const newGrid = prev.grid.map(row => row.map(cell => ({ ...cell })));
                newGrid[r][c].content = editingCellContent; 
                return { ...prev, grid: newGrid };
            });
        }
    }
  }, [selectedCells, editingCellContent, selectedCell, setStructure]);


  const handleCellStyleChange = (key, value) => {
    handleContentCommit();
    if (selectedCells.length === 0) {
      showMessage("Select cell(s) to change style."); // स्टाइल बदलने के लिए सेल का चयन करें।
      return;
    }
    setStructure(prev => {
      const newGrid = prev.grid.map(row => row.map(cell => ({ ...cell })));
      selectedCells.forEach(({ r, c }) => {
        if (!newGrid[r][c].hidden) { 
          newGrid[r][c].style = { ...newGrid[r][c].style, [key]: value };
        }
      });
      return { ...prev, grid: newGrid };
    });
  };

  const handleGlobalStyleChange = (key, value) => {
    handleContentCommit();
    setGlobalStyles(prev => ({ ...prev, [key]: value }));
  };

  const handleGlobalCellPaddingChange = (value) => {
    handleContentCommit();
    const cssValue = `${value}px`;
    setStructure(prev => {
        const newGrid = prev.grid.map(row => row.map(cell => ({ 
            ...cell, 
            style: { ...cell.style, padding: cssValue } 
        })));
        return { ...prev, grid: newGrid };
    });
    showMessage(`Default cell padding set to ${value}px.`); // डिफॉल्ट सेल पैडिंग को ${value}px पर सेट किया गया।
  };
  
  // --- PAGE CONSTRAINT LOGIC ---
  const getPageConstraintStyle = useMemo(() => {
    if (pageConstraint === 'A4') {
      return { maxWidth: '20cm' }; 
    }
    if (pageConstraint === 'Letter') {
      return { maxWidth: '8.0in' }; 
    }
    return {};
  }, [pageConstraint]);


  // --- HTML GENERATION ---

  const generateHtml = useCallback(() => {
    // Convert camelCase keys to kebab-case for CSS properties
    const styleToString = (styleObj) => 
        Object.entries(styleObj)
          .map(([key, value]) => `${key.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)}: ${value}`)
          .join('; ');

    const tableStyleObject = {
        border: globalStyles.borderCollapse === 'separate' ? globalStyles.border : 'none',
        borderCollapse: globalStyles.borderCollapse,
        padding: `${globalStyles.tablePaddingPx}px`,
        width: '100%', 
    };

    const marginV = `${globalStyles.verticalMarginPx}px`;

    if (globalStyles.tableAlignment === 'center') {
        tableStyleObject.margin = `${marginV} auto`;
    } else if (globalStyles.tableAlignment === 'left') {
        tableStyleObject.margin = `${marginV} 0 0 0`; 
    } else if (globalStyles.tableAlignment === 'right') {
        tableStyleObject.margin = `${marginV} 0 0 auto`;
    }

    const tableStyle = styleToString(tableStyleObject);
    const cellBorderStyle = globalStyles.border; 

    // Generate <col> tags for fixed column widths
    const colGroupHtml = columnWidths.map(width => 
      `<col style="width: ${width}px;">`
    ).join('\n');


    let html = `<table style="${tableStyle}">\n`;
    html += `  <colgroup>\n${colGroupHtml}\n  </colgroup>\n`;

    grid.forEach((row, rIndex) => {
      // Apply row min height style to the <tr>
      const rowMinHeight = rowMinimumHeights[rIndex];
      const rowStyle = rowMinHeight > 0 ? ` style="min-height: ${rowMinHeight}px; height: ${rowMinHeight}px;"` : '';
        
      html += `  <tr${rowStyle}>\n`;
      row.forEach((cell, cIndex) => {
        if (!cell.hidden) {
          const Tag = cell.isHeader ? 'th' : 'td';
          const rowSpanAttr = cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '';
          const colSpanAttr = cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '';
          
          const combinedStyle = {
            ...cell.style,
            // Apply border to cell only if borderCollapse is 'collapse' or if it's the only way to show border
            border: cellBorderStyle,
            // Individual cell widths are not needed since <colgroup> is used for fixed widths.
          };

          const cellStyle = styleToString(combinedStyle);

          html += `    <${Tag}${rowSpanAttr}${colSpanAttr} style="${cellStyle}">${cell.content}</${Tag}>\n`;
        }
      });
      html += '  </tr>\n';
    });

    html += '</table>';
    setHtmlOutput(html);
  }, [grid, globalStyles, rowMinimumHeights, columnWidths]);

  // Generate HTML when the table updates
  useEffect(() => {
    generateHtml();
  }, [generateHtml]);

  // --- COPY FUNCTIONALITY ---

  const copyHtml = () => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = htmlOutput;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy'); 
      document.body.removeChild(textarea);
      showMessage('HTML Code Copied!', 2000); // HTML कोड कॉपी हो गया!
    } catch (err) {
      showMessage('Failed to copy. Copy manually.'); // कॉपी करने में विफल। मैन्युअल रूप से कॉपी करें।
    }
  };

  // --- COMPONENTS ---

  const ToolbarButton = ({ Icon, label, onClick, disabled = false, active = false }) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`p-2 rounded-lg transition-all text-sm font-medium flex items-center justify-center space-x-2 
        ${disabled ? 'bg-gray-100 text-gray-400 cursor-not-allowed' :
          active ? 'bg-indigo-600 text-white hover:bg-indigo-700' :
          'bg-white text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 border border-gray-200'}
        focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-opacity-50 shadow-sm
      `}
      title={label}
    >
      <Icon className="w-4 h-4" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );

  const StyleControl = ({ label, type = 'text', value, onChange, options, onBlur }) => (
    <div className="flex flex-col space-y-1">
      <label className="block text-xs font-semibold text-gray-600">{label}</label>
      {type === 'select' ? (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur} 
          className="p-2 border border-gray-300 rounded-md text-sm focus:ring-indigo-500 focus:border-indigo-500"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          value={value}
          onBlur={onBlur}
          onChange={(e) => {
            let finalValue = e.target.value;
            if (type === 'number') {
                const num = parseInt(finalValue);
                if (!isNaN(num) && num >= 0) {
                    finalValue = num;
                } else if (finalValue === '') {
                    finalValue = 0;
                } else {
                    return; 
                }
            }
            onChange(finalValue);
          }}
          className="p-2 border border-gray-300 rounded-md text-sm focus:ring-indigo-500 focus:border-indigo-500"
        />
      )}
    </div>
  );
  
  const PageSizeSelector = () => (
    <div className="p-3 border border-gray-200 rounded-xl shadow-inner bg-gray-50 flex flex-col justify-start min-w-[200px]">
        <span className="text-xs font-bold text-indigo-700 w-full mb-1 flex items-center"><Ruler className="w-4 h-4 mr-1"/> Print Constraint</span>
        <StyleControl
            label="Page Size"
            type="select"
            value={pageConstraint}
            onChange={setPageConstraint}
            options={[
                { value: 'none', label: 'None (Full Width)' },
                { value: 'A4', label: 'A4 Portrait (210mm)' },
                { value: 'Letter', label: 'Letter (8.5in)' },
            ]}
        />
        {pageConstraint !== 'none' && (
            <p className="text-xs text-gray-500 mt-1">Table width has been constrained to {pageConstraint === 'A4' ? '20cm' : '8.0in'}.</p>
        )}
    </div>
  );


  const ControlPanel = () => {
    const getCellPaddingPx = (paddingString) => {
        if (!paddingString || typeof paddingString !== 'string') return 12;
        const parts = paddingString.split(/\s+/);
        const firstPart = parts.length > 0 ? parts[0] : '';
        const num = parseInt(firstPart.replace('px', ''));
        return isNaN(num) ? 12 : num; 
    };

    return (
      <div className="p-4 bg-white border-b border-gray-200 shadow-md">
        {message && (
          <div className="absolute top-4 right-4 bg-green-500 text-white p-3 rounded-lg shadow-xl animate-bounce z-50">
            {message}
          </div>
        )}
        <div className="flex flex-col md:flex-row gap-4">

          <PageSizeSelector />
          
          <div className="flex flex-wrap gap-2 p-3 border border-gray-200 rounded-xl shadow-inner bg-gray-50 flex-1">
            <span className="text-xs font-bold text-indigo-700 w-full mb-1">History</span>
            <ToolbarButton 
              Icon={RotateCcw} 
              label="Undo" 
              onClick={undo} 
              disabled={!canUndo} 
            />
            <ToolbarButton 
              Icon={RotateCw} 
              label="Redo" 
              onClick={redo} 
              disabled={!canRedo} 
            />
          </div>
          
          <div className="flex flex-wrap gap-2 p-3 border border-gray-200 rounded-xl shadow-inner bg-gray-50 flex-1">
            <span className="text-xs font-bold text-indigo-700 w-full mb-1">Structure</span>
            <ToolbarButton Icon={Rows} label="Add Row" onClick={() => addRow(totalRows)} />
            <ToolbarButton Icon={Plus} label="Add Column" onClick={() => addColumn(totalCols)} />
            <ToolbarButton Icon={Minus} label="Remove Row" onClick={() => removeRow(totalRows - 1)} disabled={totalRows <= 1} />
            <ToolbarButton Icon={Minus} label="Remove Column" onClick={() => removeColumn(totalCols - 1)} disabled={totalCols <= 1} />
          </div>

          <div className="flex flex-wrap gap-2 p-3 border border-gray-200 rounded-xl shadow-inner bg-gray-50 flex-1">
            <span className="text-xs font-bold text-indigo-700 w-full mb-1">Selection Actions</span>
            <ToolbarButton Icon={Merge} label="Merge" onClick={mergeCells} disabled={selectedCells.length < 2} />
            <ToolbarButton
              Icon={Scissors}
              label="Split/Unmerge"
              onClick={unmergeCells}
              disabled={selectedCells.length !== 1 || (selectedCell && selectedCell.rowSpan === 1 && selectedCell.colSpan === 1)}
            />
            <ToolbarButton
              Icon={EyeOff}
              label="Toggle Visibility"
              onClick={toggleVisibility}
              disabled={selectedCells.length === 0 || (selectedCell && selectedCell.hidden)} 
              active={selectedCell && selectedCell.style.visibility === 'hidden'}
            />
            <ToolbarButton
              Icon={Table}
              label="Header (th)"
              onClick={toggleHeader}
              disabled={selectedCells.length === 0}
              active={selectedCell && selectedCell.isHeader}
            />
            <ToolbarButton Icon={TextSelect} label="Clear Selection" onClick={clearSelection} disabled={selectedCells.length === 0} />
          </div>
        </div>

        <div className="mt-4 p-3 border border-gray-200 rounded-xl shadow-inner bg-gray-50">
          <span className="text-xs font-bold text-indigo-700 w-full mb-2 block flex items-center"><Palette className="w-4 h-4 mr-1" /> Table Styling & Spacing</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            
            <StyleControl
              label="Table Alignment"
              type="select"
              value={globalStyles.tableAlignment}
              onChange={(value) => handleGlobalStyleChange('tableAlignment', value)}
              options={[
                  { value: 'center', label: 'Center' },
                  { value: 'left', label: 'Left' },
                  { value: 'right', label: 'Right' },
              ]}
            />
            <StyleControl
              label="Vertical Margin (px)"
              type="number"
              value={globalStyles.verticalMarginPx}
              onChange={(value) => handleGlobalStyleChange('verticalMarginPx', value)}
            />
            <StyleControl
              label="Table Padding (px)"
              type="number"
              value={globalStyles.tablePaddingPx}
              onChange={(value) => handleGlobalStyleChange('tablePaddingPx', value)}
            />
            <StyleControl
              label="Cell Padding (px)"
              type="number"
              value={getCellPaddingPx(selectedCell?.style.padding || grid[0][0].style.padding)} 
              onChange={handleGlobalCellPaddingChange}
            />

            <StyleControl
              label="Border Color"
              type="color"
              value={globalStyles.border.split(' ')[2] || '#000000'}
              onChange={(value) => handleGlobalStyleChange('border', `${globalStyles.border.split(' ')[0]} ${globalStyles.border.split(' ')[1]} ${value}`)}
            />
            <StyleControl
              label="Border Width (px)"
              type="number"
              value={parseInt(globalStyles.border.split(' ')[0]) || 1}
              onChange={(value) => handleGlobalStyleChange('border', `${value}px ${globalStyles.border.split(' ')[1]} ${globalStyles.border.split(' ')[2]}`)}
            />
            <StyleControl
              label="Border Spacing"
              type="select"
              value={globalStyles.borderCollapse === 'collapse' ? 'collapse' : 'separate'}
              onChange={(value) => handleGlobalStyleChange('borderCollapse', value)}
              options={[
                { value: 'collapse', label: 'Collapsed' },
                { value: 'separate', label: 'Separate' },
              ]}
            />
          </div>
        </div>
        
        {/* Content & Cell Styling Controls */}
        <div className="flex-grow p-3 border border-gray-200 rounded-xl shadow-inner bg-gray-50 mt-4">
            <span className="text-xs font-bold text-indigo-700 w-full mb-2 block">Cell Content & Styling</span>
            {selectedCell && (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="col-span-2">
                        <StyleControl
                            label="Content"
                            value={editingCellContent} 
                            onChange={setEditingCellContent}
                            onBlur={handleContentCommit}
                        />
                    </div>
                    <StyleControl
                        label="Background Color"
                        type="color"
                        value={selectedCell.style.backgroundColor}
                        onChange={(value) => handleCellStyleChange('backgroundColor', value)}
                    />
                    <StyleControl
                        label="Text Color"
                        type="color"
                        value={selectedCell.style.color}
                        onChange={(value) => handleCellStyleChange('color', value)}
                    />
                    <StyleControl
                        label="Text Alignment"
                        type="select"
                        value={selectedCell.style.textAlign}
                        onChange={(value) => handleCellStyleChange('textAlign', value)}
                        options={[
                            { value: 'left', label: 'Left' },
                            { value: 'center', label: 'Center' },
                            { value: 'right', label: 'Right' },
                        ]}
                    />
                    <StyleControl
                        label="Cell Padding"
                        value={selectedCell.style.padding}
                        onChange={(value) => handleCellStyleChange('padding', value)}
                    />
                </div>
            )}
            {!selectedCell && selectedCells.length > 0 && (
                <p className="text-sm text-yellow-600 italic">Select only one cell for content editing.</p>
            )}
            {selectedCells.length === 0 && (
                <p className="text-sm text-gray-500 italic">Click on a cell to select it.</p>
            )}
          </div>
      </div>
    );
  };

  const TableEditor = () => (
    // Main container for the ruler and the table itself
    <div className={`w-full flex flex-col items-start ${pageConstraint !== 'none' ? 'mx-auto' : 'w-full'}`}
         style={getPageConstraintStyle}
    >
      <div className="flex w-full">
        {/* Top-Left Corner Block */}
        <div className="flex-shrink-0 bg-gray-300 border-r border-b border-gray-400" style={{ width: '30px', height: '24px' }}></div>
        
        {/* Column Ruler (Horizontal Header) */}
        {/* Use overflow-hidden here to manage ruler content, table overflow-x-auto handles the rest */}
        <div className="flex relative w-full border-b border-gray-400 bg-gray-300">
          {columnWidths.map((width, cIndex) => (
            <div 
              key={`col-ruler-${cIndex}`} 
              className={`relative flex-shrink-0 h-full p-1 text-center font-semibold text-xs text-gray-700 transition-colors ${cIndex < columnWidths.length - 1 ? 'border-r border-gray-400' : ''} ${isResizingCol === cIndex ? 'cursor-col-resize' : ''}`}
              style={{ width: `${width}px`, minWidth: `${width}px`, maxWidth: `${width}px` }}
            >
              {String.fromCharCode(65 + cIndex)} {/* A, B, C... */}
              <div 
                className={`absolute top-0 right-[-4px] w-2 h-full z-10 cursor-col-resize group flex items-center justify-center`}
                onMouseDown={(e) => startColResize(e, cIndex)} 
              >
                <div className={`w-[2px] h-full ${isResizingCol === cIndex ? 'bg-indigo-600' : 'bg-transparent group-hover:bg-gray-500'} transition-colors`}></div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex w-full overflow-x-auto">
        {/* Row Ruler (Vertical Header) */}
        <div className="flex flex-col text-xs text-gray-600 font-mono flex-shrink-0 bg-gray-200">
            {rowMinimumHeights.map((height, rIndex) => (
                <div 
                    key={`ruler-${rIndex}`} 
                    className={`relative text-center font-semibold text-gray-700 transition-colors border-r border-b border-gray-400 ${selectedCells.some(c => c.r === rIndex) ? 'bg-indigo-200 text-indigo-800' : 'hover:bg-gray-300'}`}
                    // Corrected style: Ensure lineHeight is a valid CSS string
                    style={{ minHeight: `${height}px`, width: '30px', lineHeight: `${height}px` }} 
                >
                    {rIndex + 1}
                    
                    {/* Row Resizer Handle */}
                    {rIndex < totalRows && (
                        <div 
                            className={`absolute bottom-[-4px] left-0 w-full h-2 z-10 cursor-row-resize group flex items-center justify-center`}
                            onMouseDown={(e) => startRowResize(e, rIndex)}
                        >
                             {/* Visual Divider Line */}
                             <div className={`h-[2px] w-full ${isResizingRow === rIndex ? 'bg-indigo-600' : 'bg-transparent group-hover:bg-gray-500'} transition-colors`}></div>
                        </div>
                    )}
                </div>
            ))}
        </div>
        
        {/* Actual Table Editor */}
        <div className={`flex-grow relative`}>
            <table style={{
                tableLayout: 'fixed',
                width: 'auto', // Auto width allows column widths to be respected
                minWidth: '400px',
                borderCollapse: globalStyles.borderCollapse,
                padding: `${globalStyles.tablePaddingPx}px`,
                margin: '0', // Margin controlled by parent div style for alignment
            }} className="shadow-lg"> 
                <colgroup>
                    {columnWidths.map((width, cIndex) => (
                        <col key={`col-${cIndex}`} style={{ width: `${width}px` }} />
                    ))}
                </colgroup>
                <tbody>
                {grid.map((row, rIndex) => {
                    const rowMinHeight = rowMinimumHeights[rIndex] || 40; 

                    return (
                        <tr key={rIndex} style={{ minHeight: `${rowMinHeight}px`, height: `${rowMinHeight}px` }}>
                        {row.map((cell, cIndex) => {
                            if (cell.hidden) return null;

                            const isSelected = selectedCells.some(s => s.r === rIndex && s.c === cIndex);
                            const isVisuallyHidden = cell.style.visibility === 'hidden';
                            const Tag = cell.isHeader ? 'th' : 'td';
                            const isEditingCell = selectedCells.length === 1 && selectedCells[0].r === rIndex && selectedCells[0].c === cIndex;

                            const editorStyle = {
                                ...cell.style,
                                // Use the full border style for the cell. 
                                // Since borderCollapse is 'collapse', this creates the grid lines.
                                border: globalStyles.border, 
                                minWidth: '50px',
                                boxShadow: isSelected ? 'inset 0 0 0 4px #4f46e5' : 'none',
                                cursor: 'pointer',
                                opacity: cell.hidden ? 0 : 1,
                                transition: 'box-shadow 0.15s, background-color 0.15s',
                                position: 'relative',
                                overflow: 'hidden',
                                backgroundColor: isVisuallyHidden ? '#f0f0f0' : cell.style.backgroundColor,
                                borderStyle: isVisuallyHidden && globalStyles.borderCollapse === 'collapse' ? 'dashed' : globalStyles.border.split(' ')[1],
                            };
                            
                            const cellContent = (
                                <div className={`w-full h-full flex items-center justify-center p-2 ${isVisuallyHidden ? 'opacity-50' : ''}`}>
                                    <input
                                    type="text"
                                    value={isEditingCell ? editingCellContent : cell.content} 
                                    onChange={(e) => {
                                        if (isEditingCell) {
                                            setEditingCellContent(e.target.value);
                                        }
                                    }}
                                    onBlur={handleContentCommit}
                                    className={`w-full text-${cell.style.textAlign} bg-transparent outline-none truncate border-0 text-sm ${cell.isHeader ? 'font-bold' : 'font-normal'} ${isVisuallyHidden ? 'line-through' : ''}`}
                                    style={{ color: cell.style.color, cursor: 'text' }}
                                    onClick={(e) => {
                                        if (isEditingCell) {
                                            e.stopPropagation();
                                        } else {
                                            handleCellClick(rIndex, cIndex, e.ctrlKey || e.metaKey);
                                            e.stopPropagation(); 
                                        }
                                    }}
                                    />
                                    {isVisuallyHidden && (
                                        <div className="absolute inset-0 bg-gray-200 bg-opacity-70 flex items-center justify-center pointer-events-none">
                                            <EyeOff className="w-5 h-5 text-gray-500"/>
                                            <span className="text-xs text-gray-600 ml-1 font-semibold">Hidden</span>
                                        </div>
                                    )}
                                </div>
                            );

                            return (
                                <Tag
                                    key={cIndex}
                                    rowSpan={cell.rowSpan}
                                    colSpan={cell.colSpan}
                                    onMouseDown={(e) => handleCellMouseDown(rIndex, cIndex, e)}
                                    onMouseEnter={() => handleCellMouseEnter(rIndex, cIndex)}
                                    style={{...editorStyle, userSelect: 'none'}}
                                    title={`Click and drag to select multiple cells. Hold Ctrl/Cmd for multi-select.`}
                                >
                                    {cellContent}
                                </Tag>
                            );
                        })}
                        </tr>
                    );
                })}
                </tbody>
            </table>
        </div>
      </div>
    </div>
  );

  const TablePreview = () => (
    <div className={`p-4 bg-white shadow-lg rounded-xl min-h-[200px] border border-gray-100 ${pageConstraint !== 'none' ? 'mx-auto' : 'w-full'}`}
         style={getPageConstraintStyle}
    >
      <h2 className="text-lg font-semibold mb-3 text-gray-700 flex items-center"><Table className="w-5 h-5 mr-2" /> Live Preview</h2>
      <div className="overflow-x-auto">
        <div 
          dangerouslySetInnerHTML={{ __html: htmlOutput }} 
          // Margin alignment handled here for the Preview
          style={{ 
            marginLeft: globalStyles.tableAlignment === 'center' ? 'auto' : (globalStyles.tableAlignment === 'left' ? '0' : 'auto'),
            marginRight: globalStyles.tableAlignment === 'center' ? 'auto' : (globalStyles.tableAlignment === 'right' ? '0' : 'auto'),
          }}
        />
      </div>
    </div>
  );

  const CodeViewer = () => (
    <div className="p-4 bg-gray-900 rounded-xl shadow-lg border border-gray-700">
      <h2 className="text-lg font-semibold mb-3 text-white flex items-center"><Code className="w-5 h-5 mr-2" /> Generated HTML Code</h2>
      <pre className="whitespace-pre-wrap break-all p-3 bg-gray-800 text-green-300 rounded-lg text-sm overflow-x-auto max-h-[60vh]">
        <code>{htmlOutput}</code>
      </pre>
      <button
        onClick={copyHtml}
        className="mt-4 w-full p-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition duration-150 font-semibold flex items-center justify-center"
      >
        <Code className="w-5 h-5 mr-2" /> Copy HTML Code
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-100 font-sans">
      <style>
        {`
          /* Custom cursor for resizing */
          .cursor-col-resize { cursor: col-resize; }
          .cursor-row-resize { cursor: row-resize; }
          
          /* Print Styles (Same as before for clean output) */
          @page { size: A4; margin: 1cm; }
          @media print {
            body, .min-h-screen { background: none !important; min-height: auto !important; }
            header, .p-4.bg-white.border-b, .flex.space-x-2, footer, .p-3.border.border-gray-200, .bg-gray-50, 
            .bg-white.p-4.rounded-xl.shadow-lg.border.border-gray-100:first-child,
            .bg-gray-900.rounded-xl.shadow-lg.border.border-gray-700,
            .bg-white.p-4.rounded-xl.shadow-lg.border.border-gray-100 > h2,
            .bg-white.p-4.rounded-xl.shadow-lg.border.border-gray-100 > p,
            .flex-grow.relative:before { display: none !important; }

            .p-4.bg-white.shadow-lg.rounded-xl.min-h-\\[200px\\].border.border-gray-100 {
                box-shadow: none !important; border: none !important; padding: 0 !important; margin: 0 !important; max-width: 100% !important; width: 100% !important;
            }
            table {
                width: 100% !important; table-layout: auto !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; min-height: auto !important;
            }
            table td, table th {
                border-color: #000000 !important; border-width: 1px !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; overflow: visible !important;
            }
          }
        `}
      </style>

      <header className="bg-indigo-700 p-4 shadow-lg text-white">
        <h1 className="text-2xl font-bold flex items-center">
          <Table className="w-6 h-6 mr-3" /> Interactive HTML Table Designer
        </h1>
        <p className="text-sm opacity-80">Design, style, merge, and generate clean HTML tables.</p>
      </header>
      
      <ControlPanel />

      <main className="p-4 space-y-6">
        {/* Tab Navigation */}
        <div className="flex space-x-2 border-b border-gray-300">
            <button
                onClick={() => setActiveTab('design')}
                className={`px-4 py-2 font-semibold text-lg transition-all ${activeTab === 'design' ? 'border-b-4 border-indigo-600 text-indigo-700' : 'text-gray-500 hover:text-indigo-600'}`}
            >
                Design Mode
            </button>
            <button
                onClick={() => setActiveTab('code')}
                className={`px-4 py-2 font-semibold text-lg transition-all ${activeTab === 'code' ? 'border-b-4 border-indigo-600 text-indigo-700' : 'text-gray-500 hover:text-indigo-600'}`}
            >
                Code Output
            </button>
        </div>

        {activeTab === 'design' && (
          <div className="space-y-6">
            <div className="bg-white p-4 rounded-xl shadow-lg border border-gray-100">
              <h2 className="text-lg font-semibold mb-3 text-gray-700 flex items-center"><Grid className="w-5 h-5 mr-2" /> Table Editor - Drag to Resize</h2>
              <TableEditor />
              <p className="mt-4 text-sm text-gray-500">
                <span className="font-semibold text-indigo-600">Tip:</span> Drag the lines in the Row Ruler (left) and Column Header (top) to resize rows and columns!
              </p>
            </div>
            <TablePreview />
          </div>
        )}

        {activeTab === 'code' && (
          <CodeViewer />
        )}

      </main>
      
      <footer className="p-4 text-center text-sm text-gray-500 border-t mt-8">
        Designed by Gemini. All styles are inline for maximum portability.
      </footer>
    </div>
  );
};

export default App;
