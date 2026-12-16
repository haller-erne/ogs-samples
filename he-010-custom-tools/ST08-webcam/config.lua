-- add the shared folder (..\shared)
OGS.Project.AddPath('../shared')
OGS.Project.AddPath('./modules')

-- Check, if the debugger is connected (detect, if running under VSCode Second Lua Local Debug)
require('lua-local-debugger')

requires = {
	"import_config",
	"barcode",
	"user_manager",
	"web_processview_webcam",
	"lua_tool_webcam",				-- (preliminary) tool to read a webcam video stream and save it to a file
	--"lua_tool_camera_keyence",
	--"lua_tool_delay",
	"lua_tool_snapshot",			-- download a camera image from a URL and save it to a file
	"web_barcodedetector",			-- show the webcam screen and wait for a barcode to be scanned
}
current_project.logo_file = 'logo.png'
current_project.billboard = '/web_barcodedetector/index.html'

