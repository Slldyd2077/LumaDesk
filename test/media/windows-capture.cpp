// Hosted-runner-only capture comparison. Generates a local test window,
// counts D3D11 frames and GPU texture copies, never reads pixels into CPU
// buffers, saves a picture, injects input or contacts a network service.
#include <windows.h>
#include <d3d11.h>
#include <dxgi1_2.h>
#include <dwmapi.h>
#include <windows.graphics.capture.interop.h>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>
#include <winrt/Windows.Graphics.DirectX.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <vector>

using namespace winrt;
using namespace winrt::Windows::Graphics;
using namespace winrt::Windows::Graphics::Capture;
using namespace winrt::Windows::Graphics::DirectX;
using namespace winrt::Windows::Graphics::DirectX::Direct3D11;
using Clock=std::chrono::steady_clock;
static double nowMs(){
    return std::chrono::duration<double,std::milli>(Clock::now().time_since_epoch()).count();
}
static void draw(HWND win, int n){
    MSG msg{};
    while(PeekMessageW(&msg,nullptr,0,0,PM_REMOVE)){
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    const HDC dc=GetDC(win);
    RECT rect{};
    GetClientRect(win,&rect);
    FillRect(dc,&rect,(HBRUSH)GetStockObject(BLACK_BRUSH));
    SetBkMode(dc,TRANSPARENT);
    SetTextColor(dc,RGB(180,210,235));
    const wchar_t* row=L"LumaDesk       office task       1024     1.0x     Testing display updates";
    for(int y=-(n*4)%26;y<rect.bottom;y+=26)TextOutW(dc,24,y,row,lstrlenW(row));
    RECT mark{5+(n*6)%600,30,24+(n*6)%600,58};
    FillRect(dc,&mark,(HBRUSH)GetStockObject(WHITE_BRUSH));
    ReleaseDC(win,dc);
}
struct Sample {
    std::vector<double> interval,submit;
    unsigned width=0,height=0;
    int frames=0,missing=0;
    double previous=0;
    com_ptr<ID3D11Texture2D> dest;
    void frame(ID3D11Device* device, ID3D11DeviceContext* context, ID3D11Texture2D* src){
        const double start=nowMs();
        D3D11_TEXTURE2D_DESC d{};
        src->GetDesc(&d);
        if(!dest || width!=d.Width || height!=d.Height){
            width=d.Width;
            height=d.Height;
            d.Usage=D3D11_USAGE_DEFAULT;
            d.CPUAccessFlags=0;
            d.BindFlags=D3D11_BIND_SHADER_RESOURCE;
            d.MiscFlags=0;
            dest=nullptr;
            check_hresult(device->CreateTexture2D(&d,nullptr,dest.put()));
        }
        context->CopyResource(dest.get(),src);
        submit.push_back(nowMs()-start);
        if(previous>0)interval.push_back(start-previous);
        previous=start;frames++;
    }
    double percentile(std::vector<double> x,double q){
        if(x.empty())return -1;
        std::sort(x.begin(),x.end());
        return x[(size_t)std::ceil(x.size()*q)-1];
    }
    void report(const char* name,double duration) {
        printf("{\"method\":\"%s\",\"frames\":%d,\"empty\":%d,\"width\":%u,\"height\":%u,\"seconds\":%.3f,"
          "\"fps\":%.2f,\"intervalP50\":%.2f,\"intervalP95\":%.2f,\"intervalP99\":%.2f,\"copySubmissionP50\":%.4f}\n",
          name,frames,missing,width,height,duration/1000,frames*1000/duration,percentile(interval,.5),
          percentile(interval,.95),percentile(interval,.99),percentile(submit,.5));
    }
};
static void measure(HWND win, bool useWGC) {
    const char* mode=useWGC?"WGC-window":"DXGI-output";
    try{
        com_ptr<ID3D11Device> device;
        com_ptr<ID3D11DeviceContext> context;
        D3D_FEATURE_LEVEL level;
        check_hresult(D3D11CreateDevice(nullptr,D3D_DRIVER_TYPE_HARDWARE,nullptr,D3D11_CREATE_DEVICE_BGRA_SUPPORT,
             nullptr,0,D3D11_SDK_VERSION,device.put(),&level,context.put()));
        const auto dxgi=device.as<IDXGIDevice>();
        Sample data;
        com_ptr<IDXGIOutputDuplication> duplication;
        Direct3D11CaptureFramePool pool{nullptr};
        GraphicsCaptureSession session{nullptr};
        if(useWGC){
            if(!GraphicsCaptureSession::IsSupported()) throw hresult_error(E_NOTIMPL);
            auto interop=get_activation_factory<GraphicsCaptureItem,IGraphicsCaptureItemInterop>();
            GraphicsCaptureItem item{nullptr};
            check_hresult(interop->CreateForWindow(win,guid_of<GraphicsCaptureItem>(),put_abi(item)));
            com_ptr<::IInspectable> wrapper;
            check_hresult(CreateDirect3D11DeviceFromDXGIDevice(dxgi.get(),wrapper.put()));
            auto runtime=wrapper.as<IDirect3DDevice>();
            pool=Direct3D11CaptureFramePool::CreateFreeThreaded(runtime,DirectXPixelFormat::B8G8R8A8UIntNormalized,2,item.Size());
            session=pool.CreateCaptureSession(item);
            session.StartCapture();
        }else{
            com_ptr<IDXGIAdapter> adapter;
            check_hresult(dxgi->GetAdapter(adapter.put()));
            com_ptr<IDXGIOutput> output;
            check_hresult(adapter->EnumOutputs(0,output.put()));
            check_hresult(output.as<IDXGIOutput1>()->DuplicateOutput(device.get(),duplication.put()));
        }
        double start=nowMs();
        for(int i=0;i<180;i++){
            draw(win,i);
            GdiFlush();
            double target=start+(i+1)*(1000.0/60.0);
            if(useWGC){
                auto frame=pool.TryGetNextFrame();
                if(frame){
                    auto access=frame.Surface().as<::Windows::Graphics::DirectX::Direct3D11::IDirect3DDxgiInterfaceAccess>();
                    com_ptr<ID3D11Texture2D> texture;
                    check_hresult(access->GetInterface(__uuidof(ID3D11Texture2D),texture.put_void()));
                    data.frame(device.get(),context.get(),texture.get());
                    frame.Close();
                }else data.missing++;
            }else{
                DXGI_OUTDUPL_FRAME_INFO info{};
                com_ptr<IDXGIResource> image;
                HRESULT hr=duplication->AcquireNextFrame(14,&info,image.put());
                if(hr==DXGI_ERROR_WAIT_TIMEOUT)data.missing++;
                else{
                    check_hresult(hr);
                    if(info.LastPresentTime.QuadPart>0)data.frame(device.get(),context.get(),image.as<ID3D11Texture2D>().get());
                    else data.missing++;
                    check_hresult(duplication->ReleaseFrame());
                }
            }
            const double wait=target-nowMs();
            if(wait>0)Sleep((DWORD)std::ceil(wait));
        }
        data.report(mode,nowMs()-start);
        if(session)session.Close();
        if(pool)pool.Close();
    }catch(hresult_error const& ex){
        printf("{\"method\":\"%s\",\"unsupportedOrFailed\":\"0x%08x\"}\n",mode,(unsigned)ex.code().value);
    }
}
int main(){
    char marker[64]{};
    if(!GetEnvironmentVariableA("RUNNER_ENVIRONMENT",marker,64) || strcmp(marker,"github-hosted")!=0) return 2;
    if(!GetEnvironmentVariableA("GITHUB_ACTIONS",marker,64) || strcmp(marker,"true")!=0) return 2;
    init_apartment(apartment_type::multi_threaded);
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    HWND w=CreateWindowExW(0,L"STATIC",L"LumaDesk synthetic workload",WS_VISIBLE|WS_OVERLAPPEDWINDOW,
      8,8,800,520,nullptr,nullptr,GetModuleHandleW(nullptr),nullptr);
    if(!w)return 3;
    ShowWindow(w,SW_SHOWNOACTIVATE);UpdateWindow(w);
    for(bool wgc:{false,true,true,false})measure(w,wgc);
    DestroyWindow(w);
    return 0;
}
