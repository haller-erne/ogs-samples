import './style.css'
import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

const OGS = window.OGS || {}
const video = document.querySelector('#webcam')
const cameraView = document.querySelector('#camera-view')
const cameraToggle = document.querySelector('#camera-toggle')
const cameraError = document.querySelector('#camera-error')
const cameraSelect = document.querySelector('#camera-select')
const divResult = document.querySelector('#qr-reader-results')
const defaultBarcodeFormats = ['qr_code', 'data_matrix', 'code_128']
let barcodeFormats = defaultBarcodeFormats
let detectorPromise = null

function getDetector() {
  if (!detectorPromise) {
    const formats = barcodeFormats
    const promise = fetch(wasmUrl)
      .then(async response => {
        if (!response.ok) throw new Error(`Unable to load barcode decoder: ${response.status}`)
        const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
        if (contentType === 'application/wasm') {
          await response.arrayBuffer()
          prepareZXingModule({
            overrides: { locateFile: (path, prefix) => path.endsWith('.wasm') ? wasmUrl : prefix + path }
          })
        } else {
          const wasmBinary = await response.arrayBuffer()
          prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasmBinary) } })
        }
        return new BarcodeDetector({ formats })
      })
      .catch(error => {
        if (detectorPromise === promise) detectorPromise = null
        throw error
      })
    detectorPromise = promise
  }
  return detectorPromise
}

let lastResult = ''
let lastSeenAt = 0
let stream = null
let scanTimer = null
let cameraGeneration = 0
let lifecycleStarted = false
let cameraFacingMode = 'environment'
let selectedCameraId = ''
let isPaused = true
let availableCameraCount = 0

function updatePlaybackState(paused) {
  isPaused = paused
  cameraView.classList.toggle('is-paused', paused)
  const label = paused ? 'Start scanning' : 'Pause scanning'
  cameraToggle.setAttribute('aria-label', label)
  cameraToggle.title = label
}

function waitForVideoFrame() {
  return new Promise(resolve => {
    let completed = false
    const finish = () => {
      if (completed) return
      completed = true
      clearTimeout(timeout)
      video.removeEventListener('loadeddata', finish)
      resolve()
    }
    const timeout = setTimeout(finish, 1500)
    video.addEventListener('loadeddata', finish, { once: true })
    if (video.requestVideoFrameCallback) {
      video.requestVideoFrameCallback(finish)
    } else if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      requestAnimationFrame(finish)
    }
  })
}

function pauseCamera() {
  cameraGeneration++
  clearTimeout(scanTimer)
  scanTimer = null
  video.pause()
  updatePlaybackState(true)
  lastResult = ''
  lastSeenAt = 0
}

function stopCamera() {
  pauseCamera()
  cameraToggle.disabled = false
  cameraSelect.disabled = availableCameraCount < 2
  if (stream) {
    stream.getTracks().forEach(track => track.stop())
    stream = null
  }
  video.srcObject = null
  cameraError.hidden = true
  cameraError.textContent = ''
  lastResult = ''
}

async function updateCameraOptions() {
  if (!navigator.mediaDevices?.enumerateDevices) return
  try {
    const cameras = (await navigator.mediaDevices.enumerateDevices())
      .filter(device => device.kind === 'videoinput')
    availableCameraCount = cameras.length
    if (!selectedCameraId && stream) {
      selectedCameraId = stream.getVideoTracks()[0]?.getSettings().deviceId || ''
    }
    cameraSelect.replaceChildren(...cameras.map((camera, index) => {
      const option = document.createElement('option')
      option.value = camera.deviceId
      option.textContent = camera.label || `Camera ${index + 1}`
      return option
    }))
    cameraSelect.hidden = cameras.length < 2
    cameraSelect.disabled = cameraToggle.disabled || cameras.length < 2
    if (selectedCameraId && cameras.some(camera => camera.deviceId === selectedCameraId)) {
      cameraSelect.value = selectedCameraId
    } else if (cameras.length) {
      selectedCameraId = cameras[0].deviceId
      cameraSelect.value = selectedCameraId
    }
  } catch (error) {
    console.warn('Unable to list cameras:', error)
  }
}

async function scanLoop(generation) {
  if (isPaused || generation !== cameraGeneration) return
  try {
    if (video.readyState >= video.HAVE_ENOUGH_DATA && video.videoWidth && video.videoHeight) {
      const detector = await getDetector()
      if (generation !== cameraGeneration) return
      const barcodes = await detector.detect(video)
      if (generation !== cameraGeneration) return
      const barcode = barcodes[0]
      if (barcode) {
        lastSeenAt = Date.now()
        if (barcode.rawValue !== lastResult) {
          lastResult = barcode.rawValue
          console.log('Scan result', barcode.rawValue, barcode)
          OGS.sendScanData(barcode.rawValue, barcode)
        }
      } else if (lastResult && Date.now() - lastSeenAt >= 1000) {
        lastResult = ''
      }
    }
  } catch (error) {
    console.error('Barcode detection failed:', error)
  }
  if (generation === cameraGeneration) {
    scanTimer = setTimeout(() => scanLoop(generation), 100)
  }
}

OGS.onInit = function(url) {
  lifecycleStarted = true
  console.log('OGS.onInit called:', url, OGS)
}
OGS.onShow = function() {
  lifecycleStarted = true
  console.log('OGS.onShow called!')
  OGS.Emit({ cmd: 'OnShow' })
}
OGS.onHide = function() {
  console.log('OGS.onHide called!')
  stopCamera()
  OGS.Emit({ cmd: 'OnHide' })
}
OGS.Emit = function(obj) {
  if (OGS.SendCmd) {
    OGS.SendCmd(JSON.stringify(obj))
  } else {
    console.log('OGS.Send():', obj)
    // if (obj.cmd === 'OnShow') OGS.StartCamera('environment')
  }
}
OGS.sendScanData = function(decodedText, decodedResult) {
  OGS.Emit({ cmd: 'OnScanData', decodedText, decodedResult })
}

// NOTE: this function is called from the LUA backend to start the camera
// This is done after the OnShow event is emitted from the LUA backend, so the actual sequences of events
// is:
// 1. LUA backend emits OnShow
// 2. OGS.onShow is called, which emits the OnShow command back to the LUA backend to indicate that the frontend is ready
// 3. LUA backend calls OGS.StartCamera from the OnShow handler
// 4. Camera starts and scan loop begins
// Note that this might to seem a bit weird, but all the events are asynchronous and don't return any return values!
OGS.StartCamera = async function(facingMode, formats = defaultBarcodeFormats) {
  if (!Array.isArray(formats) || formats.length === 0 || formats.some(format => typeof format !== 'string')) {
    throw new TypeError('Barcode formats must be a non-empty array of strings')
  }
  console.log('OGS.StartCamera()', facingMode, formats)
  stopCamera()
  const generation = cameraGeneration
  const supportedFormats = await BarcodeDetector.getSupportedFormats()
  if (generation !== cameraGeneration) return
  const unsupportedFormats = formats.filter(format => !supportedFormats.includes(format))
  if (unsupportedFormats.length) {
    cameraError.textContent = `Unsupported barcode formats: ${unsupportedFormats.join(', ')}`
    cameraError.hidden = false
    console.error(cameraError.textContent)
    return
  }
  if (JSON.stringify(formats) !== JSON.stringify(barcodeFormats)) {
    barcodeFormats = [...formats]
    detectorPromise = null
  }
  cameraFacingMode = facingMode || 'environment'
  await startPlayback(true)
}

async function startPlayback(previewOnly = false) {
  if (cameraToggle.disabled) return
  cameraToggle.disabled = true
  cameraSelect.disabled = true
  cameraError.hidden = true
  cameraError.textContent = ''
  const generation = cameraGeneration
  try {
    if (!stream) {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: selectedCameraId
          ? { deviceId: { exact: selectedCameraId } }
          : { facingMode: cameraFacingMode }
      })
      if (generation !== cameraGeneration) {
        newStream.getTracks().forEach(track => track.stop())
        return
      }
      stream = newStream
      video.srcObject = stream
      await updateCameraOptions()
      if (generation !== cameraGeneration) return
    }
    await video.play()
    if (generation !== cameraGeneration) return
    if (previewOnly) {
      await waitForVideoFrame()
      if (generation === cameraGeneration) video.pause()
      return
    }
    if (generation === cameraGeneration) {
      updatePlaybackState(false)
      scanLoop(generation)
    }
  } catch (error) {
    if (generation === cameraGeneration) {
      stopCamera()
      console.error('Unable to start camera:', error)
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        cameraError.textContent = 'Camera access was denied. Check the camera permissions for this page.'
      } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        cameraError.textContent = 'No camera was found. Connect a camera and try again.'
      } else if (!navigator.mediaDevices?.getUserMedia) {
        cameraError.textContent = 'Camera access is unavailable. Use a secure connection or localhost and check browser permissions.'
      } else {
        cameraError.textContent = 'Unable to start the camera. Check that it is connected and not in use by another application.'
      }
      cameraError.hidden = false
    }
  } finally {
    if (generation === cameraGeneration) {
      cameraToggle.disabled = false
      cameraSelect.disabled = availableCameraCount < 2
    }
  }
}

cameraToggle.addEventListener('click', () => {
  if (isPaused) {
    startPlayback()
  } else {
    pauseCamera()
  }
})

cameraSelect.addEventListener('change', () => {
  const wasPaused = isPaused
  selectedCameraId = cameraSelect.value
  pauseCamera()
  if (stream) {
    stream.getTracks().forEach(track => track.stop())
    stream = null
  }
  video.srcObject = null
  startPlayback(wasPaused)
})

navigator.mediaDevices?.addEventListener?.('devicechange', updateCameraOptions)

OGS.ShowScanResult = function(cmd) {
  console.log('OGS.ShowScanResult()', cmd)
  const result = JSON.parse(cmd)
  divResult.textContent = result.decodedText
  divResult.style.color = result.ret <= 0 ? 'red' : 'black'
}

window.OGS = OGS

function startStandalone() {
  if (!OGS.SendCmd && !lifecycleStarted) {
    console.info('Running in standalone mode with simulated OGS.')
    OGS.onInit(window.location.href)
    OGS.onShow()
  }
}

if (document.readyState === 'complete') {
  startStandalone()
} else {
  window.addEventListener('load', startStandalone, { once: true })
}