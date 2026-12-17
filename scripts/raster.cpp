// Scan the actual transformed triangles on three axes. Only samples inside
// from at least two directions count. Tiny intersections are contact noise.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>
using namespace std;
extern "C" void raster(float *f,int count,int* dims,uint8_t* out){
  const int stride[]={1,dims[0],dims[0]*dims[1]};
  vector<int16_t> buf(dims[0]*dims[1]*dims[2]);
  for(int i=0;i<3;++i){
    int j=(i+1)%3,k=(i+2)%3;
    fill(buf.begin(),buf.end(),0);
    for(int tri=0;tri<count;++tri){
      float *a=f+9*tri,*b=a+3,*c=b+3;
      double u=b[j]-a[j],v=b[k]-a[k],s=c[j]-a[j],t=c[k]-a[k],det=u*t-s*v;
      if(abs(det)<1.e-8)continue;
      int x0=max(0,(int)ceil(min({a[j],b[j],c[j]}))), x1=min(dims[j]-1,(int)floor(max({a[j],b[j],c[j]})));
      int y0=max(0,(int)ceil(min({a[k],b[k],c[k]}))), y1=min(dims[k]-1,(int)floor(max({a[k],b[k],c[k]})));
      for(int y=y0;y<=y1;++y)for(int x=x0;x<=x1;++x){
        double l=((x-a[j])*t-(y-a[k])*s)/det,r=((y-a[k])*u-(x-a[j])*v)/det;
        if(l<0||r<0||l+r>1)continue;
        int z=ceil(a[i]+l*(b[i]-a[i])+r*(c[i]-a[i]));
        if(z>=0&&z<dims[i])buf[x*stride[j]+y*stride[k]+z*stride[i]]+=det>0?1:-1;
      }
    }
    for(int y=0;y<dims[k];++y)for(int x=0;x<dims[j];++x){
       int w=0,idx=x*stride[j]+y*stride[k];
       for(int z=0;z<dims[i];++z,idx+=stride[i]){
         w+=buf[idx];if(w)out[idx]++;
       }
    }
  }
}
