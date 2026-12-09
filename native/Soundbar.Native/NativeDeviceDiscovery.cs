using System.Globalization;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Enumeration;
using Windows.Devices.Radios;

namespace Soundbar.Native;

internal sealed record DiscoveredSoundbar(SavedDevice Device, bool Present, bool FreshAdvertisement = false);

internal static class NativeDeviceDiscovery
{
    internal static SavedDevice? MatchSaved(IEnumerable<DiscoveredSoundbar> devices, SavedDevice target)
    {
        var observations = devices.ToArray();
        var fresh = observations.Where(x => x.FreshAdvertisement).Select(x => x.Device).ToArray();
        var freshAddress = fresh.FirstOrDefault(x => x.Address == target.Address);
        if (freshAddress != null) return freshAddress;
        var freshIdentity = fresh.Where(x => x.Name.Equals(target.Name, StringComparison.OrdinalIgnoreCase)).ToArray();
        if (freshIdentity.Length == 1) return freshIdentity[0];
        if (freshIdentity.Length > 1) return null;
        var current = observations.Where(x => x.Present).Select(x => x.Device).ToArray();
        var address = current.FirstOrDefault(x => x.Address == target.Address);
        if (address != null) return address;
        // The full advertised name includes the selected soundbar's identifier.
        // Never substitute an arbitrary S55H or choose between duplicate identities.
        var identity = current.Where(x => x.Name.Equals(target.Name, StringComparison.OrdinalIgnoreCase)).ToArray();
        if (identity.Length == 1) return identity[0];
        return devices.FirstOrDefault(x => x.Device.Address == target.Address)?.Device;
    }

    internal static async Task<(SavedDevice Target, T? Device)> Resolve<T>(SavedDevice target,
        Func<SavedDevice, CancellationToken, Task<T?>> open,
        Func<SavedDevice, CancellationToken, Task<DiscoveredSoundbar[]>>? discover,
        CancellationToken token) where T : class
    {
        token.ThrowIfCancellationRequested();
        var device = await open(target, token);
        if (device != null || discover == null) return (target, device);
        var found = await discover(target, token);
        token.ThrowIfCancellationRequested();
        target = MatchSaved(found, target) ?? target;
        return (target, await open(target, token));
    }

    internal static bool TryAddress(object? value, out ulong address)
        => ulong.TryParse((value as string)?.Replace(":", "").Replace("-", ""), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out address);

    public static async Task<DiscoveredSoundbar[]> Scan(SavedDevice? saved, CancellationToken token)
    {
        var adapter = await BluetoothAdapter.GetDefaultAsync().AsTask(token).WaitAsync(TimeSpan.FromSeconds(3), token);
        if (adapter == null) throw new IOException("Windows has no Bluetooth adapter available.");
        var radio = await adapter.GetRadioAsync().AsTask(token).WaitAsync(TimeSpan.FromSeconds(3), token);
        if (radio.State == RadioState.Off || radio.State == RadioState.Disabled)
            throw new IOException("Bluetooth is off in Windows. Turn it on, then try again.");

        object sync = new();
        var found = new Dictionary<ulong, DiscoveredSoundbar>();
        var endpoints = new Dictionary<string, DeviceInformation>();
        bool active = true;
        string? scanError = null;
        void Add(SavedDevice item, bool present, bool fresh = false)
        {
            if (!NativeController.IsSoundbar(item.Name)) return;
            lock (sync)
            {
                if (!active) return;
                if (found.TryGetValue(item.Address, out var old))
                    item = item with
                    {
                        AddressType = item.AddressType == "unspecified" ? old.Device.AddressType : item.AddressType,
                        WindowsId = item.WindowsId ?? old.Device.WindowsId
                    };
                found[item.Address] = new(item, present || old?.Present == true, fresh || old?.FreshAdvertisement == true);
            }
        }
        void AddEndpoint(DeviceInformation item)
        {
            if (!item.Properties.TryGetValue("System.Devices.Aep.DeviceAddress", out var raw) || !TryAddress(raw, out var address)) return;
            var name = item.Name;
            if (string.IsNullOrWhiteSpace(name) && saved?.Address == address) name = saved.Name;
            bool present = item.Properties.TryGetValue("System.Devices.Aep.IsPresent", out var p) && p is true
                || item.Properties.TryGetValue("System.Devices.Aep.IsConnected", out var c) && c is true;
            Add(new(address, name, saved?.Address == address ? saved.AddressType : "unspecified", item.Id), present);
        }
        var advertisements = new BluetoothLEAdvertisementWatcher { ScanningMode = BluetoothLEScanningMode.Active, AllowExtendedAdvertisements = true };
        advertisements.Received += (_, item) =>
        {
            string name = item.Advertisement.LocalName;
            if (string.IsNullOrWhiteSpace(name) && saved?.Address == item.BluetoothAddress) name = saved.Name;
            Add(new(item.BluetoothAddress, name, item.BluetoothAddressType == BluetoothAddressType.Public ? "public" : item.BluetoothAddressType == BluetoothAddressType.Random ? "random" : "unspecified"), true, true);
        };
        advertisements.Stopped += (_, item) => { if (item.Error != BluetoothError.Success) scanError = "Windows Bluetooth discovery stopped: " + item.Error + "."; };
        var watcher = DeviceInformation.CreateWatcher(BluetoothLEDevice.GetDeviceSelector(),
            ["System.Devices.Aep.DeviceAddress", "System.Devices.Aep.IsPresent", "System.Devices.Aep.IsConnected"], DeviceInformationKind.AssociationEndpoint);
        watcher.Added += (_, item) => { lock (sync) { if (!active) return; endpoints[item.Id] = item; AddEndpoint(item); } };
        watcher.Updated += (_, update) => { lock (sync) { if (active && endpoints.TryGetValue(update.Id, out var item)) { item.Update(update); AddEndpoint(item); } } };
        watcher.Removed += (_, update) => { lock (sync) endpoints.Remove(update.Id); };
        try
        {
            watcher.Start();
            advertisements.Start();
            await Task.Delay(TimeSpan.FromSeconds(8), token);
        }
        finally
        {
            lock (sync) active = false;
            advertisements.Stop();
            if (watcher.Status is DeviceWatcherStatus.Started or DeviceWatcherStatus.EnumerationCompleted) watcher.Stop();
        }
        if (scanError != null) throw new IOException(scanError);
        lock (sync) return found.Values.ToArray();
    }
}
