#!/bin/bash
# Camera capture helper script
# This script can be run from Terminal which CAN have camera permissions

OUTPUT_DIR="/Users/bard/Code/mcp-vision/tmp"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
OUTPUT_FILE="$OUTPUT_DIR/camera_$TIMESTAMP.jpg"

echo "Taking photo..."
/opt/homebrew/bin/imagesnap -w 1 "$OUTPUT_FILE"

if [ -f "$OUTPUT_FILE" ]; then
    echo "SUCCESS: Photo saved to $OUTPUT_FILE"
    # Create a marker file that MCP can check
    echo "$OUTPUT_FILE" > "$OUTPUT_DIR/latest_photo.txt"
else
    echo "ERROR: Failed to capture photo"
fi
