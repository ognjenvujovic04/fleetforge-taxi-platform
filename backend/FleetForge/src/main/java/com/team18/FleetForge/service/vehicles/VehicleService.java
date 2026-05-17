package com.team18.FleetForge.service.vehicles;

import com.team18.FleetForge.dto.vehicle.VehicleLocationDTO;
import com.team18.FleetForge.model.vehicles.Vehicle;

import java.util.List;
import java.util.Optional;

public interface VehicleService {

    List<VehicleLocationDTO> getActiveVehicleLocations();

    Optional<VehicleLocationDTO> getActiveVehicleLocationForDriver(Long driverId);
    Vehicle findById(Long id);
    void save(Vehicle vehicle);
}