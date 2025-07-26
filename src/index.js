#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const execAsync = promisify(exec);

const server = new Server(
  {
    name: 'mcp-vision',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Use a tmp directory in the Code folder (which is in allowed directories)
const IMAGE_DIR = path.join(os.homedir(), 'Code', 'mcp-vision', 'tmp');

// Ensure directory exists on startup
fs.mkdir(IMAGE_DIR, { recursive: true }).catch(console.error);

// Tool handlers
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'vision_screenshot',
        description: 'Take a screenshot and analyze it with Ollama vision model',
        inputSchema: {
          type: 'object',
          properties: {
            prompt: {
              type: 'string',
              description: 'What to analyze or look for in the screenshot',
              default: 'Describe what you see on the screen'
            },
            model: {
              type: 'string',
              description: 'Vision model to use',
              default: 'llava',
              enum: ['llava', 'bakllava', 'llava-llama3', 'llava-phi3']
            }
          },
        },
      },
      {
        name: 'vision_camera',
        description: 'Take a photo with camera and analyze it',
        inputSchema: {
          type: 'object',
          properties: {
            prompt: {
              type: 'string',
              description: 'What to analyze in the camera image',
              default: 'Describe what you see in this image'
            },
            model: {
              type: 'string',
              description: 'Vision model to use',
              default: 'llava',
              enum: ['llava', 'bakllava', 'llava-llama3', 'llava-phi3']
            }
          },
        },
      },
      {
        name: 'vision_analyze_image',
        description: 'Analyze an image file with Ollama vision model',
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Path to the image file'
            },
            prompt: {
              type: 'string',
              description: 'What to analyze',
              default: 'Describe this image'
            },
            model: {
              type: 'string',
              description: 'Vision model to use',
              default: 'llava',
              enum: ['llava', 'bakllava', 'llava-llama3', 'llava-phi3']
            }
          },
          required: ['path'],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  
  try {
    switch (name) {
      case 'vision_screenshot': {
        const { prompt = 'Describe what you see on the screen', model = 'llava' } = args;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const screenshotPath = path.join(IMAGE_DIR, `screenshot-${timestamp}.png`);
        
        // Take screenshot
        console.error(`[Vision] Taking screenshot to: ${screenshotPath}`);
        await execAsync(`screencapture -x "${screenshotPath}"`);
        
        // Verify and analyze
        const imageBuffer = await fs.readFile(screenshotPath);
        const base64Image = imageBuffer.toString('base64');
        
        console.error(`[Vision] Screenshot captured: ${imageBuffer.length} bytes`);
        console.error(`[Vision] Analyzing with ${model}...`);
        
        // Call Ollama
        const response = await fetch('http://localhost:11434/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            prompt,
            images: [base64Image],
            stream: false
          })
        });
        
        const data = await response.json();
        
        return {
          content: [
            {
              type: 'text',
              text: `📸 Screenshot Analysis\n\nImage saved to: ${screenshotPath}\nModel: ${model}\n\nAnalysis:\n${data.response}`,
            },
          ],
        };
      }
      
      case 'vision_camera': {
        const { prompt = 'Describe what you see in this image', model = 'llava' } = args;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const photoPath = path.join(IMAGE_DIR, `photo-${timestamp}.jpg`);
        
        console.error(`[Vision] Taking photo to: ${photoPath}`);
        
        // Use spawn instead of exec to avoid blocking
        const { spawn } = await import('child_process');
        const capture = spawn('/opt/homebrew/bin/imagesnap', ['-w', '1', photoPath]);
        
        // Don't wait for completion, just give it time to capture
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // Check if file was created
        let imageBuffer;
        try {
          imageBuffer = await fs.readFile(photoPath);
          console.error(`[Vision] Photo captured: ${imageBuffer.length} bytes`);
        } catch (e) {
          // If not ready, wait a bit more
          await new Promise(resolve => setTimeout(resolve, 2000));
          try {
            imageBuffer = await fs.readFile(photoPath);
            console.error(`[Vision] Photo captured after delay: ${imageBuffer.length} bytes`);
          } catch (e2) {
            throw new Error(`Photo not created at ${photoPath}. The camera may still be capturing.`);
          }
        }
        
        // Analyze the image
        const base64Image = imageBuffer.toString('base64');
        
        console.error(`[Vision] Analyzing with ${model}...`);
        
        // Call Ollama
        const response = await fetch('http://localhost:11434/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            prompt,
            images: [base64Image],
            stream: false
          })
        });
        
        const data = await response.json();
        
        return {
          content: [
            {
              type: 'text',
              text: `📷 Camera Analysis\n\nImage saved to: ${photoPath}\nModel: ${model}\n\nAnalysis:\n${data.response}`,
            },
          ],
        };
      }
      
      case 'vision_analyze_image': {
        const { path: imagePath, prompt = 'Describe this image', model = 'llava' } = args;
        
        console.error(`[Vision] Analyzing image: ${imagePath}`);
        
        // Read image
        const imageBuffer = await fs.readFile(imagePath);
        const base64Image = imageBuffer.toString('base64');
        
        console.error(`[Vision] Image size: ${imageBuffer.length} bytes`);
        console.error(`[Vision] Analyzing with ${model}...`);
        
        // Call Ollama
        const response = await fetch('http://localhost:11434/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            prompt,
            images: [base64Image],
            stream: false
          })
        });
        
        const data = await response.json();
        
        return {
          content: [
            {
              type: 'text',
              text: `🖼️ Image Analysis\n\nFile: ${imagePath}\nModel: ${model}\n\nAnalysis:\n${data.response}`,
            },
          ],
        };
      }
      
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    console.error(`[Vision] Error: ${error.message}`);
    console.error(`[Vision] Stack: ${error.stack}`);
    return {
      content: [
        {
          type: 'text',
          text: `❌ Error: ${error.message}`,
        },
      ],
    };
  }
});

// Start the server
const transport = new StdioServerTransport();
server.connect(transport);
console.error('mcp-vision MCP server running');
console.error(`Images will be saved to: ${IMAGE_DIR}`);
