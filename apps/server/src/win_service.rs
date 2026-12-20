#[cfg(windows)]
pub mod imp {
    use std::{ffi::OsString, sync::OnceLock, time::Duration};

    use tokio::sync::oneshot;
    use windows_service::{
        define_windows_service,
        service::{
            ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus,
            ServiceType,
        },
        service_control_handler::{self, ServiceControlHandlerResult},
        service_dispatcher,
    };

    pub const SERVICE_NAME: &str = "PikoMessangerServer";

    static RUN_FN: OnceLock<fn(oneshot::Receiver<()>)> = OnceLock::new();

    define_windows_service!(ffi_service_main, service_main);

    pub fn run_as_windows_service(runner: fn(oneshot::Receiver<()>)) -> Result<(), String> {
        let _ = RUN_FN.set(runner);
        service_dispatcher::start(SERVICE_NAME, ffi_service_main)
            .map_err(|e| format!("Windows servisi başlatılamadı: {e}"))
    }

    fn service_main(_args: Vec<OsString>) {
        if let Err(err) = run_service_inner() {
            tracing::error!(error = %err, "Windows servisi hata ile sonlandı");
        }
    }

    fn run_service_inner() -> Result<(), String> {
        let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
        let shutdown_tx = std::sync::Mutex::new(Some(shutdown_tx));

        let status_handle =
            service_control_handler::register(
                SERVICE_NAME,
                move |control_event| match control_event {
                    ServiceControl::Stop | ServiceControl::Shutdown => {
                        if let Ok(mut guard) = shutdown_tx.lock() {
                            if let Some(tx) = guard.take() {
                                let _ = tx.send(());
                            }
                        }
                        ServiceControlHandlerResult::NoError
                    }
                    ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
                    _ => ServiceControlHandlerResult::NotImplemented,
                },
            )
            .map_err(|e| format!("Servis kontrol işleyicisi kaydedilemedi: {e}"))?;

        status_handle
            .set_service_status(ServiceStatus {
                service_type: ServiceType::OWN_PROCESS,
                current_state: ServiceState::Running,
                controls_accepted: ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN,
                exit_code: ServiceExitCode::Win32(0),
                checkpoint: 0,
                wait_hint: Duration::default(),
                process_id: None,
            })
            .map_err(|e| format!("Servis durumu Running yapılamadı: {e}"))?;

        if let Some(runner) = RUN_FN.get() {
            runner(shutdown_rx);
        }

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Stopped,
            controls_accepted: ServiceControlAccept::empty(),
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });

        Ok(())
    }
}
