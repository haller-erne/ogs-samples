# web_barcodedetector

[![License](https://shields.io)](LICENSE)

The web_barcodedetector is a OGS addon component to allow OGS to use any device connected or integrated
webcam to be used as a barcode scanner. It uses a web view as user interface (showing the camera feed)
and reports scanned bar codes to the OGS core for further processing.

## Setup

As OGS V3.1 does not provide a package management system for its components yet, you have to copy a few files. The important thing is to copy the files (see below) into a folder which is included in the LUA search path. So either drop the files into your project folder (for a project local setup) or into one of the subfolders in the `<ogs install forlder>\lualib>` path (for a systemwide installation).

### Install files

#### Quick

For the simplest setup, create a new subfolder in your project directory (`./web_barcodedetector`) and copy
the contents of this repo into it. This will then have more files than needed (the sources of the web app),
so a production deployment can select a smaller subset of files.

#### Production deployment

For a minimized production deployment, the required steps are:

- create a new subfolder in your OGS project directory (`./web_barcodedetector` or `./shared/web_barcodedetector` if you use additional folders) or in the lualib folders (see above).
- copy the `init.lua` file into the newly created subfolder
- copy all the contents from the `web\dist` subfolder into the target `web_barcodedetector/web/dist` folder.

### Use in the OGS project

After the files have been deployed (as outlined above), using the barcode decoder in an OGS project requires two additional changes in the projects `config.lua`:

- Add the `web_barcodedetector` to the `requires` table (note, that you add the nane of the folder, not the name of the lua file)
- Modify the `current_project.billboard` variable to point to `/web_barcodedetector/index.html` (which is the barcode scanner web app). Note, that you can also use the web page for other barcode scan operations (like in-process part scans) - use the URL task feature for this!

Here is a sample `config.lua` showing the required modifications: 

```lua title="config.lua"
-- ## config.lua ##

-- Define which lua components to load:
requires = {
	"barcode",
	"user_manager",
	"web_barcodedetector",			-- Handles barcode forwarding from web app
}

-- Load the barcode detector web app into the OGS start page view:
current_project.billboard = '/web_barcodedetector/index.html'
current_project.logo_file = 'logo.png'
```

### Barcode formats

Configure the allowed barcode formats in Lua after loading the module and before
the scanner view is shown:

```lua
local scanner = require('web_barcodedetector')
scanner.config.barcodeFormats = { 'qr_code', 'data_matrix', 'code_128' }
```

These three formats are the defaults. Set a non-empty list of supported
[barcode-detector formats](https://github.com/Sec-ant/barcode-detector/tree/v3.2.3#barcode-detector),
for example `{ 'ean_13', 'code_128' }`, to change which codes are read. The
setting is sent to the web view when it is shown; show it again to apply changes.

## License

Copyright 2026 Haller + Erne GmbH

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at:

[http://apache.org](http://apache.org)

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the [LICENSE](LICENSE) and [NOTICE](NOTICE) files for the specific language governing permissions and limitations under the License.
