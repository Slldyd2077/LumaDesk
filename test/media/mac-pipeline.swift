// Synthetic, offline benchmark. This executable never asks for a display,
// captures a desktop, opens an audio device or requests an OS permission.
import Foundation
import CoreVideo
import CoreMedia
import VideoToolbox
import Metal
import IOSurface
import ScreenCaptureKit

let clock={Double(DispatchTime.now().uptimeNanoseconds)/1e6}
func metrics(_ values:[Double])->[String:Any]{
    if values.isEmpty{return ["count":0]}
    let sample=values.sorted()
    func p(_ percentile:Double)->Double {
        let i=max(0,Int(ceil(percentile*Double(sample.count)))-1)
        return (sample[i]*100).rounded()/100
    }
    return ["count":sample.count,"p50":p(0.5),"p95":p(0.95),"p99":p(0.99)]
}
enum Failure:Error{case device,render,buffer,codec(OSStatus)}
func ok(_ status:OSStatus)throws{ if status != noErr {throw Failure.codec(status)} }
final class Probe {
    let gpu:MTLDevice
    let queue:MTLCommandQueue
    var cache:CVMetalTextureCache?
    let kernel:MTLComputePipelineState
    let width:Int, height:Int
    var pool:CVPixelBufferPool?
    var enc:VTCompressionSession?
    var dec:VTDecompressionSession?
    var gpuMS=[Double](),encodeMS=[Double](),decodeMS=[Double](),totalMS=[Double]()
    var bytes=0,errors=0,verified=0,wasSurface=false
    let gate=DispatchSemaphore(value:3)
    let lock=NSLock()
    init(width:Int,height:Int) throws{
        self.width=width;self.height=height
        guard let device=MTLCreateSystemDefaultDevice(),let queue=device.makeCommandQueue() else{throw Failure.device}
        self.gpu=device;self.queue=queue
        // Moving rows and a black/white parity mark. Never read live pixels.
        let metal="""
        #include <metal_stdlib>
        using namespace metal;
        kernel void office(texture2d<float, access::write> out [[texture(0)]],
                            constant uint &index [[buffer(0)]], uint2 p [[thread_position_in_grid]]) {
            if(p.x>=out.get_width() || p.y>=out.get_height())return;
            uint row=(p.y+index*4u);
            uint x=p.x%11u, y=row%34u;
            bool ink=(p.x%512u)>36u && y>6u && y<22u &&
                  (x<2u || y%5u==0 || ((p.x/11u+row/34u)%3u==0 && x>6u));
            float shade=ink?0.84f:0.12f;
            if(p.x<64 && p.y<64) shade=(index%2u)?1.0f:0.0f;
            out.write(float4(shade,shade,shade,1.0),p);
        }
        """
        let library=try device.makeLibrary(source:metal,options:nil)
        guard let function=library.makeFunction(name:"office")else{throw Failure.render}
        kernel=try device.makeComputePipelineState(function:function)
        try ok(CVMetalTextureCacheCreate(nil,nil,device,nil,&cache))
        let properties:[CFString:Any]=[kCVPixelBufferPixelFormatTypeKey:kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey:width,kCVPixelBufferHeightKey:height,
            kCVPixelBufferMetalCompatibilityKey:true,kCVPixelBufferIOSurfacePropertiesKey:[:]]
        try ok(CVPixelBufferPoolCreate(nil,nil,properties as CFDictionary,&pool))
    }
    func start(_ codec:CMVideoCodecType,_ hardware:Bool)throws{
        let spec:[CFString:Any]=[kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder:hardware,
                                    kVTVideoEncoderSpecification_RequireHardwareAcceleratedVideoEncoder:hardware]
        try ok(VTCompressionSessionCreate(allocator:nil,width:Int32(width),height:Int32(height),codecType:codec,
            encoderSpecification:spec as CFDictionary,imageBufferAttributes:nil,compressedDataAllocator:nil,outputCallback:nil,
            refcon:nil,compressionSessionOut:&enc))
        guard let enc=enc else{throw Failure.buffer}
        try ok(VTSessionSetProperty(enc,key:kVTCompressionPropertyKey_RealTime,value:kCFBooleanTrue))
        try ok(VTSessionSetProperty(enc,key:kVTCompressionPropertyKey_AllowFrameReordering,value:kCFBooleanFalse))
        try ok(VTSessionSetProperty(enc,key:kVTCompressionPropertyKey_ExpectedFrameRate,value:60 as CFNumber))
        try ok(VTSessionSetProperty(enc,key:kVTCompressionPropertyKey_AverageBitRate,value:16000000 as CFNumber))
        try ok(VTCompressionSessionPrepareToEncodeFrames(enc))
    }
    func fail(){
        lock.lock();errors+=1;lock.unlock();gate.signal()
    }
    func decode(_ sample:CMSampleBuffer,index:Int,t0:Double,t1:Double,encoded:Double){
        lock.lock()
        let format=CMSampleBufferGetFormatDescription(sample)
        if dec==nil,let format=format{
            let attrs:[CFString:Any]=[kCVPixelBufferPixelFormatTypeKey:kCVPixelFormatType_32BGRA,
                                       kCVPixelBufferIOSurfacePropertiesKey:[:]]
            let spec=[kVTVideoDecoderSpecification_EnableHardwareAcceleratedVideoDecoder:true] as CFDictionary
            let status=VTDecompressionSessionCreate(allocator:nil,formatDescription:format,decoderSpecification:spec,
                imageBufferAttributes:attrs as CFDictionary,outputCallback:nil,decompressionSessionOut:&dec)
            if status != noErr {lock.unlock();fail();return}
        }
        bytes+=CMSampleBufferGetTotalSampleSize(sample)
        lock.unlock()
        guard let dec=dec else{fail();return}
        let begin=clock()
        let status=VTDecompressionSessionDecodeFrame(dec,sampleBuffer:sample,flags:[._EnableAsynchronousDecompression],
            infoFlagsOut:nil){[self] status,_,image,_,_ in
            let now=clock()
            guard status==noErr,let image=image else{fail();return}
            CVPixelBufferLockBaseAddress(image,.readOnly)
            let mark=CVPixelBufferGetBaseAddress(image)?.assumingMemoryBound(to:UInt8.self)[8*CVPixelBufferGetBytesPerRow(image)+32] ?? 128
            CVPixelBufferUnlockBaseAddress(image,.readOnly)
            lock.lock()
            if (index%2==1 && mark>190)||(index%2==0 && mark<64){verified+=1}
            encodeMS.append(encoded-t1);decodeMS.append(now-begin);totalMS.append(now-t0)
            lock.unlock();gate.signal()
        }
        if status != noErr{fail()}
    }
    func submit(_ i:Int)throws{
        guard let cache=cache,let pool=pool,let enc=enc else{throw Failure.device}
        guard gate.wait(timeout:.now()+3) == .success else{throw Failure.buffer}
        let t0=clock()
        var pixel:CVPixelBuffer?
        try ok(CVPixelBufferPoolCreatePixelBuffer(nil,pool,&pixel))
        guard let pixel=pixel else{throw Failure.buffer}
        wasSurface=CVPixelBufferGetIOSurface(pixel) != nil
        var resource:CVMetalTexture?
        try ok(CVMetalTextureCacheCreateTextureFromImage(nil,cache,pixel,nil,.bgra8Unorm,width,height,0,&resource))
        guard let resource=resource,let texture=CVMetalTextureGetTexture(resource),
              let commands=queue.makeCommandBuffer(),let encoder=commands.makeComputeCommandEncoder() else{throw Failure.render}
        var id=UInt32(i)
        encoder.setComputePipelineState(kernel)
        encoder.setBytes(&id,length:4,index:0);encoder.setTexture(texture,index:0)
        encoder.dispatchThreads(MTLSize(width:width,height:height,depth:1),threadsPerThreadgroup:MTLSize(width:16,height:16,depth:1))
        encoder.endEncoding()
        commands.commit()
        // Deliberate synchronization for distinct stage timings.
        commands.waitUntilCompleted()
        guard commands.status == .completed else{throw Failure.render}
        gpuMS.append((commands.gpuEndTime-commands.gpuStartTime)*1000)
        let t1=clock()
        let status=VTCompressionSessionEncodeFrame(enc,imageBuffer:pixel,presentationTimeStamp:CMTime(value:Int64(i),timescale:60),
          duration:CMTime(value:1,timescale:60),frameProperties:nil,infoFlagsOut:nil){ [self] status,flags,sample in
            let at=clock()
            guard status==noErr,let sample=sample,!flags.contains(.frameDropped) else{fail();return}
            decode(sample,index:i,t0:t0,t1:t1,encoded:at)
        }
        try ok(status)
    }
    func hardware(_ s:VTSession?,_ name:CFString)->Any{
        guard let s=s else{return NSNull()}
        let result=UnsafeMutablePointer<Unmanaged<CFTypeRef>?>.allocate(capacity:1)
        result.initialize(to:nil)
        defer{result.deinitialize(count:1);result.deallocate()}
        if VTSessionCopyProperty(s,key:name,allocator:nil,valueOut:result)==noErr,
           let n=result.pointee?.takeRetainedValue() as? NSNumber{return n.boolValue}
        return NSNull()
    }
    func run(_ codec:CMVideoCodecType,_ accelerated:Bool)throws->[String:Any]{
        defer{
            if let e=enc{VTCompressionSessionInvalidate(e)}
            if let d=dec{VTDecompressionSessionInvalidate(d)}
        }
        try start(codec,accelerated)
        let count=120,begin=clock()
        for i in 0..<count {
            let remainder=begin+Double(i)*1000/60-clock()
            if remainder>0 {Thread.sleep(forTimeInterval:remainder/1000)}
            try autoreleasepool{try submit(i)}
        }
        try ok(VTCompressionSessionCompleteFrames(enc!,untilPresentationTimeStamp:.invalid))
        if let d=dec{try ok(VTDecompressionSessionWaitForAsynchronousFrames(d))}
        let duration=clock()-begin
        return ["inputFrames":count,"elapsedMs":duration,"verifiedMarkers":verified,"failedFrames":errors,
            "surfaceBacked":wasSurface,"bytes":bytes,"metalMs":metrics(gpuMS),"encodeMs":metrics(encodeMS),
            "decodeMs":metrics(decodeMS),"renderToDecodedMs":metrics(totalMS),"decodedFps":1000*Double(totalMS.count)/duration,
            "hardwareEncode":hardware(enc,kVTCompressionPropertyKey_UsingHardwareAcceleratedVideoEncoder),
            "hardwareDecode":hardware(dec,kVTDecompressionPropertyKey_UsingHardwareAcceleratedVideoDecoder)]
    }
}
let variants:[(String,CMVideoCodecType)]=[("H264",kCMVideoCodecType_H264),("H265",kCMVideoCodecType_HEVC)]
let sizes=[(1920,1080),(2560,1440),(2560,1600),(3840,2160)]
for dimensions in sizes {
    for (name,codec) in variants {
        for hardware in (dimensions.0==1920 ? [true,false] : [true]){
            var record:[String:Any]=["source":"synthetic-metal","width":dimensions.0,"height":dimensions.1,"codec":name,
                "requestHardware":hardware,"hardwareDecoderAvailable":VTIsHardwareDecodeSupported(codec)]
            do{
                let test=try Probe(width:dimensions.0,height:dimensions.1)
                record["metrics"]=try test.run(codec,hardware)
            }catch{record["failure"]=String(describing:error)}
            if let blob=try? JSONSerialization.data(withJSONObject:record,options:[.sortedKeys]){
                print(String(decoding:blob,as:UTF8.self));fflush(stdout)
            }
        }
    }
}
