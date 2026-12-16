"use client";

import { useEffect, useState } from "react";
import {
  ClipboardCheck,
  FilePen,
  Stethoscope,
  AudioLines,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Metric } from "@heartbeat/shared/components/metric";
import { Empty, Status } from "@heartbeat/shared/components/ui";
import { FieldError } from "@heartbeat/shared/components/field-error";
import { loadDepartmentOverview } from "@heartbeat/shared/lib/operations";
import { errorMessage } from "@heartbeat/shared/lib/errors";
import type { DepartmentOverview } from "@heartbeat/shared/lib/model";

// A head of department sees how their department is working: who is in it, its
// devices, and examination counts. Nothing here identifies a patient.
export default function DepartmentPage() {
  const { workspace, membership, snapshot } = useWorkspace();
  const [overview, setOverview] = useState<DepartmentOverview | null>(null);
  const [error, setError] = useState("");
  const isHead = !!membership?.department_head;

  useEffect(() => {
    if (!isHead) return;
    let current = true;
    loadDepartmentOverview(workspace.id)
      .then((data) => current && setOverview(data))
      .catch(
        (failure) =>
          current &&
          setError(errorMessage(failure, "The department overview could not be loaded.")),
      );
    return () => {
      current = false;
    };
    // Reload when the workspace's data refreshes.
  }, [isHead, workspace.id, snapshot]);

  if (!isHead)
    return (
      <section className="panel">
        <Empty title="For heads of department">
          Your organization administrator can make you head of your department.
        </Empty>
      </section>
    );

  return (
    <>
      <PageHeading
        title={overview?.department || membership?.department || "My department"}
        description="Staff, devices and examination counts for the last 30 days. Patient details stay in each clinician’s records."
        action="none"
      />
      <FieldError message={error} />
      {overview && (
        <>
          <div className="metrics-grid">
            <Metric
              label="Examinations"
              value={overview.exams_30d}
              detail="Started in the last 30 days"
              icon={Stethoscope}
            />
            <Metric
              label="Signed"
              value={overview.signed_30d}
              detail="Signed in the last 30 days"
              icon={ClipboardCheck}
              tint="blue"
            />
            <Metric
              label="Awaiting signature"
              value={overview.awaiting_signature}
              detail="Drafts and records ready for review"
              icon={FilePen}
              tint="peach"
            />
            <Metric
              label="Recordings"
              value={overview.recordings_30d}
              detail="Stored in the last 30 days"
              icon={AudioLines}
            />
          </div>
          <section className="panel">
            <div className="section-title">
              <h2>Clinicians</h2>
            </div>
            {overview.members.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Status</th>
                      <th>Exams (30 days)</th>
                      <th>Awaiting signature</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.members.map((member) => {
                      const counts = overview.by_clinician.find(
                        (row) => row.member_id === member.id,
                      );
                      return (
                        <tr key={member.id}>
                          <td>
                            <strong>{member.display_name}</strong>
                            <small className="table-subline">
                              {member.department_head ? "Head of department" : member.email}
                            </small>
                          </td>
                          <td>
                            <Status value={member.status} />
                          </td>
                          <td>{counts?.exams_30d ?? 0}</td>
                          <td>{counts?.awaiting_signature ?? 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No one in this department yet">
                Your organization administrator assigns people to departments.
              </Empty>
            )}
          </section>
          <section className="panel">
            <div className="section-title">
              <h2>Devices</h2>
            </div>
            {overview.devices.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Device</th>
                      <th>Serial number</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.devices.map((device) => (
                      <tr key={device.id}>
                        <td>
                          <strong>{device.name}</strong>
                          <small className="table-subline">{device.model}</small>
                        </td>
                        <td>{device.serial_number}</td>
                        <td>
                          <Status value={device.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No devices assigned">
                Devices assigned to this department appear here.
              </Empty>
            )}
          </section>
        </>
      )}
    </>
  );
}
