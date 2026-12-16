"use client";
import { useState } from "react";
import {
  ChevronRight,
  HeartPulse,
  Plus,
  Search,
  Stethoscope,
  Wrench,
  PackageCheck,
} from "lucide-react";
import { useWorkspace } from "@heartbeat/shared/components/workspace-context";
import { PageHeading } from "@heartbeat/shared/components/page-heading";
import { Dialog, Empty, Status } from "@heartbeat/shared/components/ui";
import { Metric } from "@heartbeat/shared/components/metric";
import { DeviceForm } from "@heartbeat/shared/components/forms/device-form";
import type { Device } from "@heartbeat/shared/lib/model";

export default function DevicesPage() {
  const { devices, modalBusy } = useWorkspace();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [editing, setEditing] = useState<Device | "new" | null>(null);
  const visible = devices.filter(
    (device) =>
      (filter === "All" || device.status === filter) &&
      `${device.name} ${device.serial_number} ${device.model}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        title="Device inventory"
        description="Keep track of every stethoscope, its assignment and service status."
        action="none"
      >
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={17} />
          Add device
        </button>
      </PageHeading>
      <div className="metrics-grid">
        <Metric
          label="Registered devices"
          value={devices.length}
          detail="Physical devices in this workspace"
          icon={Stethoscope}
        />
        <Metric
          label="Available for use"
          value={
            devices.filter((device) =>
              ["Available", "In service"].includes(device.status),
            ).length
          }
          detail="According to your inventory status"
          icon={PackageCheck}
          tint="blue"
        />
        <Metric
          label="Under maintenance"
          value={
            devices.filter((device) => device.status === "Maintenance").length
          }
          detail="Awaiting service or inspection"
          icon={Wrench}
          tint="peach"
        />
      </div>
      <section className="panel">
        <div className="list-toolbar">
          <div className="search-field">
            <Search size={17} />
            <input
              aria-label="Search devices"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Device name, model or serial…"
            />
          </div>
          <select
            className="filter-select"
            aria-label="Filter device status"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            {["All", "Available", "In service", "Maintenance", "Retired"].map(
              (value) => (
                <option key={value}>{value}</option>
              ),
            )}
          </select>
        </div>
        {!visible.length ? (
          <Empty
            title={
              devices.length
                ? "No matching devices"
                : "A home for your stethoscopes"
            }
          >
            Add a device to record its serial number, department and maintenance
            status.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Serial number</th>
                  <th>Department</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((device) => (
                  <tr key={device.id}>
                    <td>
                      <div className="person">
                        <div className="feature-icon">
                          <HeartPulse size={20} />
                        </div>
                        <div>
                          <strong>{device.name}</strong>
                          <span>{device.model}</span>
                        </div>
                      </div>
                    </td>
                    <td className="mono-text">{device.serial_number}</td>
                    <td>{device.department || "Unassigned"}</td>
                    <td>
                      <Status value={device.status} />
                    </td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setEditing(device)}
                      >
                        Manage
                        <ChevronRight size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="context-note">
        <HeartPulse size={18} />
        <p>
          Inventory status is entered by your team. Live battery, connection and
          firmware updates are not available in this app.
        </p>
      </div>
      {editing && (
        <Dialog
          busy={modalBusy}
          title={editing === "new" ? "Add a device" : "Manage device"}
          subtitle="Track the physical device and where it belongs."
          onClose={() => setEditing(null)}
        >
          <DeviceForm
            device={editing === "new" ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        </Dialog>
      )}
    </>
  );
}
