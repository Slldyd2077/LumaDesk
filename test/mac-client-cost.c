// Local benchmark only. The parent passes PIDs reported for its own
// disposable Electron app. No process enumeration or elevated privileges.
#include <libproc.h>
#include <sys/resource.h>
#include <mach/mach_time.h>
#include <stdio.h>
#include <stdlib.h>

int main(int argc, const char *argv[]) {
  if (argc < 2 || argc > 48) return 2;
  mach_timebase_info_data_t tb;
  if(mach_timebase_info(&tb)!=KERN_SUCCESS) return 3;
  const double secondsPerTick=(double)tb.numer/tb.denom/1e9;
  for (int i=1; i<argc; i++) {
    int pid=atoi(argv[i]);
    if(pid<2) return 2;
    struct rusage_info_v6 r={0};
    if (proc_pid_rusage(pid, RUSAGE_INFO_V6, (rusage_info_t *)&r)) continue;
    printf("%d %.9f %.9f %.3f %.0f\n",pid,
      ((double)r.ri_user_time+(double)r.ri_system_time)*secondsPerTick,
      (double)r.ri_energy_nj/1e9,(double)r.ri_phys_footprint/1048576.,
      (double)r.ri_pkg_idle_wkups);
  }
  return 0;
}
