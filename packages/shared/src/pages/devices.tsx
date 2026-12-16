"use client";
import { HeartPulse, Mic, ShieldCheck, Stethoscope } from "lucide-react";
import { SectionTitle, Status } from "../components/ui";
import { useWorkspace } from "../components/workspace-context";
import { PageHeading } from "../components/page-heading";
import { MicrophoneCheck } from "../components/microphone-check";

export function DevicesPage() {
  const { devices, openModal } = useWorkspace();
  return (
    <>
      <PageHeading
        title="Audio input"
        description="Check your microphone before recording a heart or lung examination."
        action="none"
      />
      <MicrophoneCheck />
      <div className="device-layout device-guidance">
        <section className="panel device-setup">
          <div className="feature-icon">
            <Mic size={25} aria-hidden="true" />
          </div>
          <h2>Record with your selected microphone</h2>
          <p>
            Choose the correct audio input in your browser or device settings.
            Check the signal above, then start an examination to record.
          </p>
          <button
            className="button primary"
            onClick={() => openModal({ type: "new-exam" })}
          >
            <HeartPulse size={17} aria-hidden="true" />
            Start examination
          </button>
        </section>
        <section className="panel">
          <SectionTitle title="Before you record" />
          <div className="device-requirements">
            {[
              "Confirm the patient’s identity and recording authorization.",
              "Choose a quiet location and the correct audio input.",
              "Select the heart or lung examination site before capture.",
              "Play back each recording and check for noise or interruptions.",
            ].map((item, index) => (
              <div key={item}>
                <span>{index + 1}</span>
                <p>{item}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="context-note">
        <Stethoscope size={20} aria-hidden="true" />
        <p>
          Stethoscope pairing is not available in this app. A listed device is
          an inventory record, not a connected audio source.
        </p>
      </div>
      {devices.length > 0 && (
        <section className="panel assigned-devices">
          <SectionTitle title="Organization devices" />
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Department</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((device) => (
                  <tr key={device.id}>
                    <td>
                      <strong>{device.name}</strong>
                      <small className="table-subline">
                        {device.model} · {device.serial_number}
                      </small>
                    </td>
                    <td>{device.department || "Unassigned"}</td>
                    <td>
                      <Status value={device.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="bottom-grid device-guidance">
        <section className="panel summary-card">
          <Mic size={23} aria-hidden="true" />
          <h3>If your microphone disconnects</h3>
          <p>
            Reconnect the input and check it again. A recording stops if its
            input disconnects. Review the clip before deciding whether to keep
            it or record another.
          </p>
        </section>
        <section className="panel summary-card">
          <ShieldCheck size={23} aria-hidden="true" />
          <h3>Review every recording</h3>
          <p>
            Automated signal quality and diagnostic analysis are not available.
            Listen to the audio and document your own clinical assessment.
          </p>
        </section>
      </div>
    </>
  );
}
